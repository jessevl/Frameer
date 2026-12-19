// @file managed.go
// @description Managed mode: an app is managed by Yard when its <PREFIX>_YARD_URL and <PREFIX>_SUITE_SECRET are both set. From the secret two keys are derived so neither use can become the other: the push key (HMAC-SHA256 of "yard-suite-push-v1", hex) guards Yard's push routes, and the sign-in key (HMAC-SHA256 of "yard-suite-signin-v1", raw) signs Yard's id tokens. The secret itself is never kept past this derivation, logged or returned.
// Used by: each app's internal/suite (New, with the app's Options) and internal/server (routes, hooks). Contract: each app's docs/api/suite-accounts.md.
package suite

import (
	"crypto/subtle"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/suitetoken"
)

// Options are what differs between apps. Every field but RefuseDisabledOnEveryAuth is required.
type Options struct {
	// ClientID is the app's id in Yard: the `aud` of its tokens and the `client_id` of its sign-in ("drift").
	ClientID string
	// Name is the app's name in the messages people see ("You don't have access to Drift. Ask your Yard admin.").
	Name string
	// EnvPrefix names the app's variables in the start-up warnings ("DRIFT" for DRIFT_YARD_URL and DRIFT_SUITE_SECRET).
	EnvPrefix string
	// RefuseDisabledOnEveryAuth makes RegisterHooks refuse a disabled account in OnRecordAuthRequest, which every
	// session passes (password, Yard, refresh), at priority -100 so it runs before a session service's own hook there,
	// under the hook id "<ClientID>SuiteDisabled" (Harbour). Off (Drift, Lighthouse, Reel), only a refresh is checked
	// there; the sign-in route checks `disabled` itself and password sign-in is closed.
	RefuseDisabledOnEveryAuth bool
}

// Managed is the managed-mode state. A nil *Managed is a standalone app.
type Managed struct {
	opts    Options
	yardURL string
	pushKey string
	v       *suitetoken.Verifier // the id-token check (token.go)
	now     func() time.Time

	// OnAccess is told when a person's access starts or ends (disabled, enabled, removed), so the app can stop what a
	// session does not cover (Reel: signed stream links and TV playback). Set once at start; nil when nothing needs it.
	OnAccess func(userID string, enabled bool)
}

// New returns the managed state, or nil for a standalone app. yardURL and secret are the app's <PREFIX>_YARD_URL and
// <PREFIX>_SUITE_SECRET. One variable alone, a secret that is not 64 hex characters, or Options the verifier refuses (an
// empty ClientID) is logged once (never the secret) and leaves the app standalone.
func New(o Options, yardURL, secret string, log *slog.Logger) *Managed {
	if yardURL == "" && secret == "" {
		return nil
	}
	if yardURL == "" || secret == "" {
		log.Warn(o.EnvPrefix + "_YARD_URL and " + o.EnvPrefix + "_SUITE_SECRET must both be set to be managed by Yard; staying standalone")
		return nil
	}
	keys, err := suitetoken.Derive(secret)
	if err != nil {
		log.Warn(o.EnvPrefix + "_SUITE_SECRET must be 64 hex characters; staying standalone")
		return nil
	}
	v, err := suitetoken.NewVerifier(keys.Signin, yardURL, o.ClientID)
	if err != nil {
		log.Warn(o.EnvPrefix + " suite options: " + err.Error())
		return nil
	}
	m := &Managed{opts: o, yardURL: yardURL, pushKey: keys.Push, v: v, now: time.Now}
	v.Now = func() time.Time { return m.now() }
	return m
}

// On reports whether the app is managed. Safe on nil.
func (m *Managed) On() bool { return m != nil }

// YardURL is Yard's address for the browser ("" when standalone).
func (m *Managed) YardURL() string {
	if m == nil {
		return ""
	}
	return m.yardURL
}

// PushAuthorized checks `Authorization: Suite <push key>` in constant time.
func (m *Managed) PushAuthorized(r *http.Request) bool {
	scheme, key, ok := strings.Cut(r.Header.Get("Authorization"), " ")
	if !ok || scheme != "Suite" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(key), []byte(m.pushKey)) == 1
}

// PushRoute binds a route guarded by the push key (404 standalone, 401 without the key) and unbound from PocketBase's
// reject-unknown-token check, so an Authorization header it cannot load as a session is not refused first. Safe on a
// nil *Managed (standalone: the route answers 404).
func (m *Managed) PushRoute(r *router.Router[*core.RequestEvent], method, path string, h func(e *core.RequestEvent) error) *router.Route[*core.RequestEvent] {
	return r.Route(method, path, m.guard(h)).Unbind(apis.DefaultRejectUnknownTokenMiddlewareId)
}

// guard answers 404 when standalone (as if the route were absent) and 401 without the push key.
func (m *Managed) guard(h func(e *core.RequestEvent) error) func(e *core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if !m.On() {
			return e.NotFoundError("", nil)
		}
		if !m.PushAuthorized(e.Request) {
			return router.NewUnauthorizedError("Missing or invalid suite key.", nil)
		}
		return h(e)
	}
}

// AccessChanged tells OnAccess that a person's access started (enabled) or ended. Safe on nil.
func (m *Managed) AccessChanged(userID string, enabled bool) {
	if m != nil && m.OnAccess != nil {
		m.OnAccess(userID, enabled)
	}
}
