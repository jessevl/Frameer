// @file answer.go
// @description The 429 answer with Retry-After, and the failed sign-in budget that counts only failures.
// Used by: Lighthouse's and Reel's /v1 budget, password sign-in, Yard sign-in and setup claim.
package ratelimit

import (
	"strconv"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"
)

// RetryAfter is the Retry-After value for a wait: whole seconds rounded up, at least 1.
func RetryAfter(wait time.Duration) string {
	secs := int(wait.Seconds() + 0.999)
	if secs < 1 {
		secs = 1
	}
	return strconv.Itoa(secs)
}

// TooMany sets Retry-After for wait and returns a 429 with msg, in PocketBase's error shape.
func TooMany(e *core.RequestEvent, wait time.Duration, msg string) error {
	e.Response.Header().Set("Retry-After", RetryAfter(wait))
	return router.NewTooManyRequestsError(msg, nil)
}

// Failed sign-ins allowed per client per window.
const (
	AuthFailuresPerWindow = 20
	AuthFailureWindow     = time.Minute
)

// AuthFailures is the failed-password budget of one server: only wrong credentials count, not every request. Past
// the budget a client is refused until the window ends, even with the right password, so a password cannot be
// guessed at request speed. Lighthouse and Reel: wrong PocketBase sign-ins, Yard sign-ins and dead claim links share it.
type AuthFailures struct{ l *Limiter }

// NewAuthFailures returns an empty budget: AuthFailuresPerWindow failures per client in a fixed AuthFailureWindow.
func NewAuthFailures() *AuthFailures {
	return &AuthFailures{l: NewFixed(AuthFailuresPerWindow, AuthFailureWindow)}
}

// Limiter is the budget's limiter, to persist it (Persistent) if the app has the rate_limits table.
func (a *AuthFailures) Limiter() *Limiter { return a.l }

// Wait is how long client must still wait, or 0.
func (a *AuthFailures) Wait(client string) time.Duration { return a.l.Wait("auth:" + client) }

// Record counts one failed attempt of client.
func (a *AuthFailures) Record(client string) { a.l.Allow("auth:" + client) }
