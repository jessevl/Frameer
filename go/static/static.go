// @file static.go
// @description The parts of serving the built app that the apps share: the cache policy (Vite's content-hashed /assets/ immutable, everything else revalidated on every load, a few paths no-cache), the build directory lookups, and Lighthouse's and Reel's catch-all handler with its JSON 404 on API paths.
// Used by: each app's internal/server/static.go. Drift's and Harbour's catch-all handlers and their pre-compressed copies are their own (the two serve .br/.gz copies by different rules) and stay in the apps; Yard's serves an embedded build with a placeholder page.
//
// A missing file with an extension is a 404, not index.html, so a stale script URL fails loudly. With no build
// present only the API is served.
package static

import (
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"

	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"

	"github.com/jessevl/frameer/go/apierr"
)

func init() {
	// The web app manifest of the PWA; Go's table does not know the extension.
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

const (
	// CacheImmutable is for Vite's content-hashed output under /assets/.
	CacheImmutable = "public, max-age=31536000, immutable"
	// CacheRevalidate is for everything else (index.html, icons): a release reaches the service worker at once.
	CacheRevalidate = "public, max-age=0, must-revalidate"
	// CacheNoCache is for the service worker and the manifest where an app asks for it: the browser asks the server
	// every time, so a new version of the app is noticed on the next visit.
	CacheNoCache = "no-cache"
)

// CacheControl is the policy for a request path. noCache lists the paths that get CacheNoCache (Harbour: "/sw.js"
// and "/manifest.webmanifest"); the other apps pass none.
func CacheControl(urlPath string, noCache ...string) string {
	clean := path.Clean(urlPath)
	for _, p := range noCache {
		if clean == p {
			return CacheNoCache
		}
	}
	if strings.HasPrefix(clean, "/assets/") {
		return CacheImmutable
	}
	return CacheRevalidate
}

// emptyFS serves nothing, so a missing build gives 404s instead of nil-pointer panics.
type emptyFS struct{}

func (emptyFS) Open(string) (fs.File, error) { return nil, fs.ErrNotExist }

// FrontendFS picks the directory to serve: the configured one first, then the usual locations (Docker image,
// running from backend/, running from the repo root). It logs the choice. Drift and Harbour.
func FrontendFS(configured string) fs.FS {
	candidates := []string{"/app/frontend/dist", "../frontend/dist", "./frontend/dist"}
	if configured != "" {
		candidates = append([]string{configured}, candidates...)
	}
	for _, dir := range candidates {
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			log.Printf("Serving frontend from %s", dir)
			return os.DirFS(dir)
		}
	}
	log.Printf("Warning: no frontend build found in %v; only the API is served", candidates)
	return emptyFS{}
}

// BuildFS serves dir, or ../frontend/dist, whichever has an index.html, or nothing when neither has (a Go-only
// development run), so a missing build gives 404s instead of panics. Lighthouse and Reel.
func BuildFS(dir string) fs.FS {
	for _, d := range []string{dir, "../frontend/dist"} {
		if d == "" {
			continue
		}
		if _, err := os.Stat(path.Join(d, "index.html")); err == nil {
			return os.DirFS(d)
		}
	}
	return emptyFS{}
}

// Fallback is the /{path...} catch-all of an app with a Miniflux-shaped API (Lighthouse, Reel). PocketBase's own
// routes (/api/..., /_/...) and the app's are more specific and win; this only sees what nothing else claimed.
// Paths under apiPrefixes (each ends in "/"; "/v1/" also covers "/v1") and /health answer the JSON 404
// {"error_message": "Not Found"} and never the app; so does any method but GET and HEAD, and every path when there
// is no build.
func Fallback(fsys fs.FS, apiPrefixes []string) func(*core.RequestEvent) error {
	files := apis.Static(fsys, false)
	return func(e *core.RequestEvent) error {
		p := e.Request.URL.Path
		// Any method reaches here (a /v1 group is Any, so a GET-only catch-all would conflict with it); only reads get the app.
		if e.Request.Method != http.MethodGet && e.Request.Method != http.MethodHead {
			return apierr.NotFound(e, "Not Found")
		}
		for _, prefix := range apiPrefixes {
			if strings.HasPrefix(p+"/", prefix) || p == "/health" {
				return apierr.NotFound(e, "Not Found")
			}
		}
		if _, err := fs.Stat(fsys, "index.html"); err != nil {
			return apierr.NotFound(e, "Not Found")
		}
		e.Response.Header().Set("Cache-Control", CacheControl(p))
		if path.Ext(p) != "" {
			return files(e)
		}
		return e.FileFS(fsys, "index.html")
	}
}
