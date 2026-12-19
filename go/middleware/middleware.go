// @file middleware.go
// @description The pieces of the apps' global middleware that are the same everywhere: path tests (the dashboard, PocketBase's reset by e-mail, the auth actions worth limiting), the home-only database admin, the security headers, the realtime headers, and the GET /api/health answer.
// Used by: each app's internal/server/middleware.go, which keeps its own securityMiddleware: the order of the checks, its Content-Security-Policy, its rate limiting and its texts are the app's.
package middleware

import (
	"context"
	"maps"
	"net/http"
	"path"
	"strings"

	"ganigeorgiev.com/pocketbase/pocketbase/core"

	"github.com/jessevl/frameer/go/netaddr"
)

// AdminHomeOnly is the 403 text for the database admin (dashboard or superuser token) from a public address.
const AdminHomeOnly = "The database admin is only available from your home network."

// IsAdminUIPath matches PocketBase's dashboard (/_/...).
func IsAdminUIPath(urlPath string) bool {
	return urlPath == "/_" || strings.HasPrefix(urlPath, "/_/")
}

// IsPasswordResetPath matches PocketBase's reset by e-mail on every auth collection (users and superusers): POST
// /api/collections/{collection}/request-password-reset and confirm-password-reset. A self-hosted install has no mail
// server, so passwords are reset by Yard or by the app's <PREFIX>_RESET_ADMIN_PASSWORD only, and these answer 404.
func IsPasswordResetPath(method, urlPath string) bool {
	if method != http.MethodPost || !strings.HasPrefix(urlPath, "/api/collections/") {
		return false
	}
	switch path.Base(urlPath) {
	case "request-password-reset", "confirm-password-reset":
		return true
	}
	return false
}

// authActions are the collection auth actions that can be used to guess credentials or spam mail.
var authActions = map[string]bool{
	"auth-with-password":   true,
	"auth-with-otp":        true,
	"request-otp":          true,
	"request-verification": true,
}

// IsAuthAction matches /api/collections/{collection}/{action} for the auth actions that can be used to guess
// credentials or spam mail, on every auth collection (superuser logins included). The method is the caller's to check;
// the app adds its own paths (its claim and invitation links, Yard sign-in).
func IsAuthAction(urlPath string) bool {
	if !strings.HasPrefix(urlPath, "/api/collections/") {
		return false
	}
	return authActions[path.Base(urlPath)]
}

// GuardSuperuser keeps the database admin at home. For the dashboard (adminUI) and any request with superuser auth:
// on a public name (Yard's gate) they do not exist (404, for every client address); from a public address they
// are refused with AdminHomeOnly (403), so a token minted at home does not work outside. publicHost is only asked
// about those requests. nil lets the request go on.
func GuardSuperuser(e *core.RequestEvent, adminUI bool, publicHost func(*http.Request) bool) error {
	if !adminUI && !e.HasSuperuserAuth() {
		return nil
	}
	if publicHost(e.Request) {
		return e.NotFoundError("", nil)
	}
	if !netaddr.IsPrivate(e.RealIP()) {
		return e.ForbiddenError(AdminHomeOnly, nil)
	}
	return nil
}

// SecurityHeaders sets the headers every app sends on every response: no sniffing, framed only by itself, the origin
// only as a cross-origin referrer, and the app's Permissions-Policy.
func SecurityHeaders(h http.Header, permissionsPolicy string) {
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	h.Set("Permissions-Policy", permissionsPolicy)
}

// RealtimeHeaders keeps reverse proxies from buffering PocketBase's realtime event stream (GET /api/realtime).
func RealtimeHeaders(e *core.RequestEvent) {
	if e.Request.URL.Path == "/api/realtime" && e.Request.Method == http.MethodGet {
		h := e.Response.Header()
		h.Set("Cache-Control", "no-cache, no-transform")
		h.Set("X-Accel-Buffering", "no")
	}
}

// Health answers GET /api/health with {"status":"ok","version":version}. signedIn, if given, adds fields to the
// answer for a signed-in request (Yard: the Docker and OS versions); nothing else is told to anyone.
//
// PocketBase already owns that route and a second registration panics, so this middleware answers first.
// Superusers fall through to PocketBase's own response because the admin dashboard reads diagnostics
// (canBackup, realIP) from it.
func Health(version string, signedIn func(context.Context) map[string]string) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if e.Request.Method != http.MethodGet || e.Request.URL.Path != "/api/health" || e.HasSuperuserAuth() {
			return e.Next()
		}
		body := map[string]string{"status": "ok", "version": version}
		if e.Auth != nil && signedIn != nil {
			maps.Copy(body, signedIn(e.Request.Context()))
		}
		return e.JSON(http.StatusOK, body)
	}
}
