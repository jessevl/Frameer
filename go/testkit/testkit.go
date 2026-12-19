// @file testkit.go
// @description The test-app harness the apps share: a temporary PocketBase app with the app's schema (migrated once per test binary, copied per test), a Server that builds the real router as at start, request helpers, and small record helpers.
// Used by: each app's internal/testutil, which binds a Harness to its name and default client address and keeps its own seeds (users with its fields, workspaces, households).
//
// Only tests import this package (through the app's testutil): it imports PocketBase's tests package and testing, and
// nothing in an app's production build reaches it. The app's testutil imports its migrations for their side effect;
// the template is built from whatever migrations are registered in the test binary.
package testkit

import (
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
)

// Harness makes the test apps of one app. Keep one per test binary, as a package variable of the app's testutil.
type Harness struct {
	// Name prefixes the temporary directories: "drift" gives "drift-test-seed-*".
	Name string
	// RemoteAddr is the client address Server.Do sends from when a Request names none: a home address, so the rules
	// for public addresses do not trip tests ("192.168.1.10:40000" in Drift and Reel, "192.168.1.9:4321" in Harbour,
	// "192.168.0.2:1234" in Lighthouse).
	RemoteAddr string

	// The migrated data directory, built once per test binary and kept in memory. Running every migration was most
	// of a test's setup (about 200 ms on a fast laptop, more on CI); a copy of an already migrated directory leaves
	// PocketBase nothing to apply.
	templateOnce  sync.Once
	templateFiles map[string][]byte
	templateErr   error
}

// NewApp creates a temporary PocketBase app with the full schema applied and removes it when the test ends.
func (h *Harness) NewApp(t testing.TB) *tests.TestApp {
	t.Helper()
	app, err := h.newApp()
	if err != nil {
		t.Fatalf("create test app: %v", err)
	}
	t.Cleanup(app.Cleanup)
	return app
}

// NewAppFactory is for tests.ApiScenario.TestAppFactory; setup registers hooks and routes before the app serves.
func (h *Harness) NewAppFactory(setup func(app *tests.TestApp)) func(t testing.TB) *tests.TestApp {
	return func(t testing.TB) *tests.TestApp {
		t.Helper()
		app, err := h.newApp()
		if err != nil {
			t.Fatalf("create test app: %v", err)
		}
		if setup != nil {
			setup(app)
		}
		return app
	}
}

func (h *Harness) newApp() (*tests.TestApp, error) {
	h.templateOnce.Do(func() { h.templateFiles, h.templateErr = h.buildTemplate() })
	if h.templateErr != nil {
		return nil, fmt.Errorf("build migrated template: %w", h.templateErr)
	}
	dir, err := os.MkdirTemp("", h.Name+"-test-seed-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	for rel, data := range h.templateFiles {
		path := filepath.Join(dir, rel)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(path, data, 0o644); err != nil {
			return nil, err
		}
	}
	// PocketBase clones the directory and applies only the migrations it is missing.
	return tests.NewTestAppWithConfig(core.BaseAppConfig{DataDir: dir, EncryptionEnv: "pb_test_env"})
}

// buildTemplate migrates an empty data dir (not PocketBase's bundled fixtures: a clean database with the system
// collections and the app's schema only) and reads its files back.
func (h *Harness) buildTemplate() (map[string][]byte, error) {
	seed, err := os.MkdirTemp("", h.Name+"-test-seed-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(seed)
	app, err := tests.NewTestAppWithConfig(core.BaseAppConfig{DataDir: seed, EncryptionEnv: "pb_test_env"})
	if err != nil {
		return nil, err
	}
	dataDir := app.DataDir()
	defer os.RemoveAll(dataDir)
	// Closing the databases checkpoints the WAL, so the .db files hold the whole schema.
	if err := app.ResetBootstrapState(); err != nil {
		return nil, fmt.Errorf("close template app: %w", err)
	}
	files := map[string][]byte{}
	err = filepath.WalkDir(dataDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(dataDir, path)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		files[rel] = data
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read template: %w", err)
	}
	return files, nil
}

// CreateUser saves a verified user in `users` with its name set to the e-mail. Hooks registered on app run as usual.
func CreateUser(t testing.TB, app core.App, email, password string) *core.Record {
	t.Helper()
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	user := core.NewRecord(users)
	user.SetEmail(email)
	user.SetPassword(password)
	user.SetVerified(true)
	user.Set("name", email)
	if err := app.Save(user); err != nil {
		t.Fatalf("create user %s: %v", email, err)
	}
	return user
}

// Token returns an auth token for the user, for the Authorization header in API tests.
func Token(t testing.TB, user *core.Record) string {
	t.Helper()
	token, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	return token
}

// BuildMux creates a fresh router and lets every OnServe hook bind its routes on it, as at server start.
func BuildMux(app core.App) (http.Handler, error) {
	router, err := apis.NewRouter(app)
	if err != nil {
		return nil, fmt.Errorf("create router: %w", err)
	}
	var mux http.Handler
	err = app.OnServe().Trigger(&core.ServeEvent{App: app, Router: router}, func(e *core.ServeEvent) error {
		var buildErr error
		mux, buildErr = e.Router.BuildMux()
		return buildErr
	})
	if err != nil {
		return nil, fmt.Errorf("build router: %w", err)
	}
	return mux, nil
}

// Server is a test app plus its fully built HTTP router (PocketBase's API and everything bound to OnServe).
type Server struct {
	App        *tests.TestApp
	mux        atomic.Pointer[http.Handler]
	remoteAddr string
}

// NewServer creates a test app, lets setup register hooks and OnServe routes, then builds the router.
// Create the app's records on s.App afterwards, so the registered hooks run for them.
func (h *Harness) NewServer(t testing.TB, setup func(app *tests.TestApp)) *Server {
	t.Helper()
	app := h.NewApp(t)
	if setup != nil {
		setup(app)
	}
	s := &Server{App: app, remoteAddr: h.RemoteAddr}
	if err := s.Build(); err != nil {
		t.Fatal(err)
	}
	return s
}

// Build creates a fresh router and lets every OnServe hook bind its routes on it, as at server start.
func (s *Server) Build() error {
	mux, err := BuildMux(s.App)
	if err != nil {
		return err
	}
	s.mux.Store(&mux)
	return nil
}

// Restart rebuilds the router, so handlers that keep state in memory (the tus lockers) start over while the data
// directory stays: what a server restart looks like to a client that resumes an upload.
func (s *Server) Restart(t testing.TB) {
	t.Helper()
	if err := s.Build(); err != nil {
		t.Fatal(err)
	}
}

// Handler serves requests through whichever router is current, for use with httptest.NewServer.
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { (*s.mux.Load()).ServeHTTP(w, r) })
}

// Request describes one HTTP call. Token is sent as the Authorization header (add "Bearer " yourself or not); Body
// is sent as JSON.
type Request struct {
	Method string
	URL    string
	Token  string
	Body   string
	// RemoteAddr overrides the client address (default: the Harness's RemoteAddr), for rate-limit and admin tests.
	RemoteAddr string
	// ContentType overrides the default application/json.
	ContentType string
	// Headers are extra request headers; empty values are skipped.
	Headers map[string]string
	// Chunked sends the body without a Content-Length, as a chunked transfer does.
	Chunked bool
}

// Do runs the request through the router.
func (s *Server) Do(r Request) *httptest.ResponseRecorder {
	req := httptest.NewRequest(r.Method, r.URL, strings.NewReader(r.Body))
	req.Header.Set("Content-Type", "application/json")
	if r.Chunked {
		req.ContentLength = -1
	}
	if r.ContentType != "" {
		req.Header.Set("Content-Type", r.ContentType)
	}
	for k, v := range r.Headers {
		if v != "" {
			req.Header.Set(k, v)
		}
	}
	if r.Token != "" {
		req.Header.Set("Authorization", r.Token)
	}
	req.RemoteAddr = s.remoteAddr
	if r.RemoteAddr != "" {
		req.RemoteAddr = r.RemoteAddr
	}
	rec := httptest.NewRecorder()
	(*s.mux.Load()).ServeHTTP(rec, req)
	return rec
}

// Get is shorthand for Do with GET.
func (s *Server) Get(url, token string) *httptest.ResponseRecorder {
	return s.Do(Request{Method: http.MethodGet, URL: url, Token: token})
}

// ExplainPlan returns the `EXPLAIN QUERY PLAN` detail lines for query, joined with newlines.
// Pass the same SQL the application runs, with {:name} placeholders and params bound, so the plan is the real one.
func ExplainPlan(t testing.TB, app core.App, query string, params dbx.Params) string {
	t.Helper()
	var rows []struct {
		Detail string `db:"detail"`
	}
	if err := app.DB().NewQuery("EXPLAIN QUERY PLAN " + query).Bind(params).All(&rows); err != nil {
		t.Fatalf("explain %q: %v", query, err)
	}
	lines := make([]string, len(rows))
	for i, r := range rows {
		lines[i] = r.Detail
	}
	return strings.Join(lines, "\n")
}
