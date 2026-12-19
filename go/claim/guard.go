// @file guard.go
// @description The setup token check: constant time, and after WrongTokensMax wrong tokens a 429 for
// WrongTokenBlock, the right token too. Two counting designs: one count for the whole server
// (Drift, Harbour) or one per client address (Lighthouse, Reel).
// Used by: the claim flow (flow.go); Harbour's POST /api/setup with its setup secret (Expires).
package claim

import (
	"net/http"
	"sync"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/ratelimit"
)

// The texts every app answers with.
const blockedText = "Too many wrong tokens. Try again in a minute."

// The 401 texts of the two designs.
const (
	// WrongTokenText is Drift's and Harbour's.
	WrongTokenText = "The setup token is missing or wrong."
	// WrongTokenTextShort is Lighthouse's and Reel's.
	WrongTokenTextShort = "Setup token missing or wrong."
)

// GuardOptions are where the apps' guards differ.
type GuardOptions struct {
	// WrongText is the 401 for a missing or wrong token: WrongTokenText or WrongTokenTextShort.
	WrongText string
	// PerClient counts wrong tokens per client address in a fixed window that starts with the first wrong one, and
	// the 429 carries Retry-After (Lighthouse, Reel). Without it (Drift, Harbour) one count serves the whole server:
	// the right token resets it, the fifth wrong one blocks every client for WrongTokenBlock from then, and the 429
	// has no Retry-After.
	PerClient bool
	// Expires, when set, refuses every token after it with ExpiredText (401), before the token is compared and
	// without counting (Harbour's setup secret, printed at start).
	Expires     time.Time
	ExpiredText string
}

// Guard checks the setup token.
type Guard struct {
	token string
	o     GuardOptions
	now   func() time.Time

	// PerClient: the wrong tokens of each client.
	wrong *ratelimit.Limiter

	// One count for the server.
	mu      sync.Mutex
	fails   int
	blocked time.Time
}

// NewGuard returns the guard of token, or nil when token is empty (no claim: the route answers 404).
func NewGuard(token string, o GuardOptions) *Guard {
	if token == "" {
		return nil
	}
	g := &Guard{token: token, o: o, now: time.Now}
	if o.PerClient {
		g.wrong = ratelimit.NewFixed(WrongTokensMax, WrongTokenBlock)
	}
	return g
}

// Check answers nil for the right token, a 429 while blocked and a 401 for a missing, wrong or expired one.
func (g *Guard) Check(e *core.RequestEvent) error {
	if g.wrong != nil {
		if err := g.Blocked(e); err != nil {
			return err
		}
		return g.Match(e)
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if err := g.blockedLocked(); err != nil {
		return err
	}
	return g.matchLocked(e.Request)
}

// Blocked answers the 429 while the client (or, with one count, the server) is blocked; nil otherwise. It counts nothing.
func (g *Guard) Blocked(e *core.RequestEvent) error {
	if g.wrong != nil {
		if wait := g.wrong.Wait("setup:" + e.RealIP()); wait > 0 {
			return ratelimit.TooMany(e, wait, blockedText)
		}
		return nil
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.blockedLocked()
}

// Match compares the token: nil when right, else a 401 that counts towards the block (an expired one does not count).
func (g *Guard) Match(e *core.RequestEvent) error {
	if g.wrong != nil {
		if err := g.expired(); err != nil {
			return err
		}
		if TokenMatches(e.Request.Header.Get(TokenHeader), g.token) {
			return nil
		}
		g.wrong.Allow("setup:" + e.RealIP())
		return router.NewUnauthorizedError(g.o.WrongText, nil)
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.matchLocked(e.Request)
}

func (g *Guard) blockedLocked() error {
	if g.now().Before(g.blocked) {
		return router.NewApiError(http.StatusTooManyRequests, blockedText, nil)
	}
	return nil
}

func (g *Guard) expired() error {
	if !g.o.Expires.IsZero() && g.now().After(g.o.Expires) {
		return router.NewApiError(http.StatusUnauthorized, g.o.ExpiredText, nil)
	}
	return nil
}

func (g *Guard) matchLocked(r *http.Request) error {
	if err := g.expired(); err != nil {
		return err
	}
	if TokenMatches(r.Header.Get(TokenHeader), g.token) {
		g.fails = 0
		return nil
	}
	if g.fails++; g.fails >= WrongTokensMax {
		g.fails, g.blocked = 0, g.now().Add(WrongTokenBlock)
	}
	return router.NewApiError(http.StatusUnauthorized, g.o.WrongText, nil)
}
