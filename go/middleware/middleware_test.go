// @file middleware_test.go
// @description Tests the path tests, the superuser guard (public name 404, public address 403, home and plain requests pass, the public-host check asked only for the database admin), the security and realtime headers, and the health answer (anonymous, signed in with and without extra fields, superusers and other methods fall through).
package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"

	"github.com/jessevl/frameer/go/testkit"
)

func TestPathTests(t *testing.T) {
	for p, want := range map[string]bool{"/_": true, "/_/": true, "/_/#/logs": true, "/_x": false, "/api/_/": false} {
		if got := IsAdminUIPath(p); got != want {
			t.Errorf("IsAdminUIPath(%q) = %v", p, got)
		}
	}
	for _, c := range []struct {
		method, path string
		want         bool
	}{
		{"POST", "/api/collections/users/request-password-reset", true},
		{"POST", "/api/collections/_superusers/confirm-password-reset", true},
		{"GET", "/api/collections/users/request-password-reset", false},
		{"POST", "/api/collections/users/auth-with-password", false},
		{"POST", "/api/other/request-password-reset", false},
	} {
		if got := IsPasswordResetPath(c.method, c.path); got != c.want {
			t.Errorf("IsPasswordResetPath(%s %s) = %v", c.method, c.path, got)
		}
	}
	for p, want := range map[string]bool{
		"/api/collections/users/auth-with-password":         true,
		"/api/collections/_superusers/auth-with-otp":        true,
		"/api/collections/users/request-otp":                true,
		"/api/collections/users/request-verification":       true,
		"/api/collections/users/request-password-reset":     false,
		"/api/collections/users/auth-refresh":               false,
		"/api/elsewhere/auth-with-password":                 false,
		"/api/collections/users/records/auth-with-password": true,
	} {
		if got := IsAuthAction(p); got != want {
			t.Errorf("IsAuthAction(%q) = %v", p, got)
		}
	}
}

var harness = &testkit.Harness{Name: "frameer-mw", RemoteAddr: "192.168.1.10:40000"}

type fixture struct {
	s          *testkit.Server
	public     bool
	asked      int
	user, root string
}

func newFixture(t *testing.T, signedIn func(context.Context) map[string]string) *fixture {
	f := &fixture{}
	f.s = harness.NewServer(t, func(app *tests.TestApp) {
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			se.Router.BindFunc(Health("1.2.3", signedIn))
			se.Router.BindFunc(func(e *core.RequestEvent) error {
				if err := GuardSuperuser(e, IsAdminUIPath(e.Request.URL.Path), func(*http.Request) bool { f.asked++; return f.public }); err != nil {
					return err
				}
				SecurityHeaders(e.Response.Header(), "camera=()")
				RealtimeHeaders(e)
				if e.Request.URL.Path == "/api/realtime" {
					return e.NoContent(http.StatusNoContent) // PocketBase's stream would hold the request open
				}
				return e.Next()
			})
			se.Router.GET("/ok", func(e *core.RequestEvent) error { return e.String(http.StatusOK, "ok") })
			return se.Next()
		})
	})
	f.user = testkit.Token(t, testkit.CreateUser(t, f.s.App, "u@example.com", "password1234"))
	supers, err := f.s.App.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		t.Fatal(err)
	}
	su := core.NewRecord(supers)
	su.SetEmail("root@example.com")
	su.SetPassword("password1234")
	if err := f.s.App.Save(su); err != nil {
		t.Fatal(err)
	}
	f.root = testkit.Token(t, su)
	return f
}

const public = "203.0.113.9:5555"

func TestGuardSuperuser(t *testing.T) {
	f := newFixture(t, nil)
	do := func(url, token, addr string) (int, string) {
		rec := f.s.Do(testkit.Request{Method: http.MethodGet, URL: url, Token: token, RemoteAddr: addr})
		var body struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		return rec.Code, body.Message
	}

	// Plain requests: never asked about the host, from anywhere.
	for _, addr := range []string{"", public} {
		if code, _ := do("/ok", f.user, addr); code != 200 {
			t.Errorf("user from %q: %d", addr, code)
		}
	}
	if f.asked != 0 {
		t.Errorf("the public-host check ran %d times for plain requests", f.asked)
	}

	// The database admin from home passes; from a public address it is refused.
	if code, _ := do("/ok", f.root, ""); code != 200 {
		t.Errorf("superuser at home: %d", code)
	}
	if code, msg := do("/ok", f.root, public); code != 403 || msg != AdminHomeOnly {
		t.Errorf("superuser from outside: %d %q", code, msg)
	}
	if code, msg := do("/_/", "", public); code != 403 || msg != AdminHomeOnly {
		t.Errorf("dashboard from outside: %d %q", code, msg)
	}

	// On a public name it does not exist, from home too.
	f.public = true
	for _, c := range []struct{ url, token string }{{"/ok", f.root}, {"/_/", ""}} {
		if code, _ := do(c.url, c.token, ""); code != 404 {
			t.Errorf("%s on a public name: %d", c.url, code)
		}
	}
	if code, _ := do("/ok", f.user, ""); code != 200 {
		t.Errorf("user on a public name: %d", code)
	}
}

func TestHeaders(t *testing.T) {
	f := newFixture(t, nil)
	rec := f.s.Get("/ok", "")
	for k, want := range map[string]string{
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options":        "SAMEORIGIN",
		"Referrer-Policy":        "strict-origin-when-cross-origin",
		"Permissions-Policy":     "camera=()",
		"X-Accel-Buffering":      "",
	} {
		if got := rec.Header().Get(k); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
	// The realtime stream (the fixture answers it before PocketBase's stream would).
	rec2 := f.s.Get("/api/realtime", "")
	if rec2.Header().Get("X-Accel-Buffering") != "no" || rec2.Header().Get("Cache-Control") != "no-cache, no-transform" {
		t.Errorf("realtime headers: %v", rec2.Header())
	}
	rec3 := f.s.Do(testkit.Request{Method: http.MethodPost, URL: "/api/realtime", Body: "{}"})
	if rec3.Header().Get("X-Accel-Buffering") != "" {
		t.Errorf("POST /api/realtime got the stream headers")
	}
}

func TestHealth(t *testing.T) {
	extra := func(context.Context) map[string]string { return map[string]string{"docker": "27.1"} }
	for name, signedIn := range map[string]func(context.Context) map[string]string{"plain": nil, "extra": extra} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, signedIn)
			read := func(token string) map[string]any {
				rec := f.s.Get("/api/health", token)
				if rec.Code != 200 {
					t.Fatalf("%d %s", rec.Code, rec.Body)
				}
				var body map[string]any
				_ = json.Unmarshal(rec.Body.Bytes(), &body)
				return body
			}
			anon := read("")
			if anon["status"] != "ok" || anon["version"] != "1.2.3" || len(anon) != 2 {
				t.Errorf("anonymous: %v", anon)
			}
			user := read(f.user)
			wantDocker := map[string]any{"plain": nil, "extra": "27.1"}[name]
			if user["version"] != "1.2.3" || user["docker"] != wantDocker {
				t.Errorf("signed in: %v", user)
			}
			// A superuser gets PocketBase's own answer (its dashboard reads canBackup from it).
			if root := read(f.root); root["version"] != nil || root["data"] == nil {
				t.Errorf("superuser: %v", root)
			}
		})
	}
}
