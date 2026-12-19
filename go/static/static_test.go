// @file static_test.go
// @description Tests the cache policy (with and without no-cache paths), the .webmanifest type, the two build lookups, and the Lighthouse/Reel catch-all: index.html for app routes, the JSON 404 on API prefixes, /health, other methods and missing files with an extension, and API-only without a build.
package static

import (
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"

	"github.com/jessevl/frameer/go/testkit"
)

func TestCacheControlPolicy(t *testing.T) {
	for path, want := range map[string]string{
		"/assets/index-abc123.js": CacheImmutable,
		"/assets/../sw.js":        CacheRevalidate,
		"/sw.js":                  CacheRevalidate,
		"/manifest.webmanifest":   CacheRevalidate,
		"/index.html":             CacheRevalidate,
		"/icons/icon-192.png":     CacheRevalidate,
	} {
		if got := CacheControl(path); got != want {
			t.Errorf("%s: %q, want %q", path, got, want)
		}
	}
	// Harbour's no-cache paths.
	for path, want := range map[string]string{
		"/assets/index-abc123.js": CacheImmutable,
		"/sw.js":                  CacheNoCache,
		"/./sw.js":                CacheNoCache,
		"/manifest.webmanifest":   CacheNoCache,
		"/index.html":             CacheRevalidate,
	} {
		if got := CacheControl(path, "/sw.js", "/manifest.webmanifest"); got != want {
			t.Errorf("no-cache %s: %q, want %q", path, got, want)
		}
	}
}

func TestWebManifestType(t *testing.T) {
	if got := mime.TypeByExtension(".webmanifest"); got != "application/manifest+json" {
		t.Errorf("webmanifest is served as %q", got)
	}
}

func write(t *testing.T, dir, name, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(filepath.Join(dir, name)), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestFrontendFS(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "a.txt", "x") // a directory is enough, index.html or not
	if _, err := fs.Stat(FrontendFS(dir), "a.txt"); err != nil {
		t.Errorf("configured dir not served: %v", err)
	}
	t.Chdir(t.TempDir())
	if _, err := fs.Stat(FrontendFS(filepath.Join(dir, "gone")), "index.html"); err == nil {
		t.Error("no build must serve nothing")
	}
}

func TestBuildFS(t *testing.T) {
	t.Chdir(t.TempDir())
	dir := t.TempDir()
	write(t, dir, "a.txt", "x")
	if _, err := fs.Stat(BuildFS(dir), "a.txt"); err == nil {
		t.Error("a dir without index.html must not be served")
	}
	write(t, dir, "index.html", "<title>x</title>")
	if _, err := fs.Stat(BuildFS(dir), "a.txt"); err != nil {
		t.Errorf("build not served: %v", err)
	}
	if _, err := fs.Stat(BuildFS(""), "index.html"); err == nil {
		t.Error("no build must serve nothing")
	}
}

var harness = &testkit.Harness{Name: "frameer-static", RemoteAddr: "192.168.1.10:40000"}

func server(t *testing.T, fsys fs.FS) *testkit.Server {
	return harness.NewServer(t, func(app *tests.TestApp) {
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			se.Router.Any("/{path...}", Fallback(fsys, []string{"/v1/", "/api/", "/stream/"}))
			return se.Next()
		})
	})
}

func TestFallback(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "index.html", "<!doctype html><title>App</title>")
	write(t, dir, "assets/app-abc.js", "console.log(1)")
	write(t, dir, "sw.js", "// sw")
	s := server(t, BuildFS(dir))

	for _, url := range []string{"/", "/feeds/3", "/claim/abc"} {
		rec := s.Get(url, "")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), "<title>App</title>") || rec.Header().Get("Cache-Control") != CacheRevalidate {
			t.Errorf("%s: %d %q %q", url, rec.Code, rec.Header().Get("Cache-Control"), rec.Body)
		}
	}
	if rec := s.Get("/assets/app-abc.js", ""); rec.Code != 200 || rec.Header().Get("Cache-Control") != CacheImmutable {
		t.Errorf("hashed asset: %d %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	if rec := s.Get("/sw.js", ""); rec.Code != 200 || rec.Header().Get("Cache-Control") != CacheRevalidate {
		t.Errorf("sw.js: %d %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	notFound := `{"error_message":"Not Found"}`
	for _, url := range []string{"/assets/gone.js", "/v1", "/v1/x", "/stream/x", "/health"} {
		rec := s.Get(url, "")
		if rec.Code != 404 || strings.Contains(rec.Body.String(), "<title>") {
			t.Errorf("%s: %d %q", url, rec.Code, rec.Body)
		}
		if url != "/assets/gone.js" && strings.TrimSpace(rec.Body.String()) != notFound {
			t.Errorf("%s body = %s", url, rec.Body)
		}
	}
	if rec := s.Do(testkit.Request{Method: http.MethodPost, URL: "/feeds"}); rec.Code != 404 || strings.TrimSpace(rec.Body.String()) != notFound {
		t.Errorf("POST: %d %s", rec.Code, rec.Body)
	}
}

func TestFallbackWithoutABuild(t *testing.T) {
	t.Chdir(t.TempDir())
	s := server(t, BuildFS(t.TempDir()))
	if rec := s.Get("/", ""); rec.Code != 404 || strings.TrimSpace(rec.Body.String()) != `{"error_message":"Not Found"}` {
		t.Errorf("/: %d %s", rec.Code, rec.Body)
	}
}
