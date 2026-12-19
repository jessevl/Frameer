// @file ratelimit.go
// @description In-memory rate limiter keyed by an arbitrary string (a client address, a user id, a link). Two window
// designs: a sliding window (Drift's and Harbour's: at most limit events in any window) and a fixed window
// (Lighthouse's and Reel's: a window starts with a key's first event and ends one window length later).
// Used by: the apps' auth rate limiting, public routes, failed sign-in budgets and the setup claim (go/claim).
//
// Stale keys are swept lazily during a call, so there is no background goroutine to start or leak. State lives in
// memory; Persist (persist.go) mirrors it to the rate_limits table so a restart keeps it.
package ratelimit

import (
	"sync"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// fixedSweepEvery is how often a fixed-window limiter drops expired windows.
const fixedSweepEvery = 5 * time.Minute

// Limiter allows at most limit events per key within a window.
type Limiter struct {
	limit  int
	window time.Duration
	fixed  bool
	now    func() time.Time

	mu        sync.Mutex
	hits      map[string][]time.Time  // sliding: the accepted events inside the window
	buckets   map[string]*fixedWindow // fixed: the current window of each key
	lastSweep time.Time

	// Set by Persist.
	app       core.App
	bucket    string
	dirty     bool
	flushing  bool
	lastFlush time.Time
	writeMu   sync.Mutex
}

// fixedWindow is a fixed window: count events so far, and when the window ends.
type fixedWindow struct {
	count   int
	resetAt time.Time
}

// New creates a sliding-window limiter: at most limit events per key in any window. Rejected events are not
// recorded, so a blocked client is released one window after its oldest accepted event.
func New(limit int, window time.Duration) *Limiter {
	return &Limiter{limit: limit, window: window, now: time.Now, hits: map[string][]time.Time{}}
}

// NewFixed creates a fixed-window limiter: a key's window starts with its first event and ends one window later,
// when the whole budget comes back at once. Rejected events are not counted.
func NewFixed(limit int, window time.Duration) *Limiter {
	return &Limiter{limit: limit, window: window, fixed: true, now: time.Now, buckets: map[string]*fixedWindow{}}
}

// Allow records an event for key and reports whether it is within the limit.
func (l *Limiter) Allow(key string) bool {
	ok, _, _ := l.Check(key)
	return ok
}

// Check records an event for key and reports whether it is within the limit, how many events are left in the
// window, and, when refused, how long until the key may send one again: for a fixed window when the window ends,
// for a sliding one when its oldest event leaves the window.
func (l *Limiter) Check(key string) (allowed bool, remaining int, retryAfter time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if l.fixed {
		return l.checkFixed(key, now)
	}
	l.sweep(now)
	recent := l.prune(l.hits[key], now)
	if len(recent) >= l.limit {
		l.hits[key] = recent
		return false, 0, l.until(recent, now)
	}
	l.hits[key] = append(recent, now)
	l.markDirty(now)
	return true, l.limit - len(recent) - 1, 0
}

func (l *Limiter) checkFixed(key string, now time.Time) (bool, int, time.Duration) {
	l.sweepFixed(now)
	b := l.buckets[key]
	if b == nil || !now.Before(b.resetAt) {
		l.buckets[key] = &fixedWindow{count: 1, resetAt: now.Add(l.window)}
		l.markDirty(now)
		return true, l.limit - 1, 0
	}
	if b.count < l.limit {
		b.count++
		l.markDirty(now)
		return true, l.limit - b.count, 0
	}
	return false, 0, b.resetAt.Sub(now)
}

// Wait says, without counting an event, how long key must wait when it has used its budget; otherwise 0.
func (l *Limiter) Wait(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if l.fixed {
		b := l.buckets[key]
		if b == nil || !now.Before(b.resetAt) || b.count < l.limit {
			return 0
		}
		return b.resetAt.Sub(now)
	}
	events, ok := l.hits[key]
	if !ok {
		return 0
	}
	recent := l.prune(events, now)
	l.hits[key] = recent
	if len(recent) < l.limit {
		return 0
	}
	return l.until(recent, now)
}

// until is how long until the oldest of a full window's events leaves it.
func (l *Limiter) until(recent []time.Time, now time.Time) time.Duration {
	return recent[0].Add(l.window).Sub(now)
}

// prune drops events older than the window. The slice is reused in place.
func (l *Limiter) prune(events []time.Time, now time.Time) []time.Time {
	kept := events[:0]
	for _, t := range events {
		if now.Sub(t) < l.window {
			kept = append(kept, t)
		}
	}
	return kept
}

// sweep removes keys with no recent events, at most once per window.
func (l *Limiter) sweep(now time.Time) {
	if now.Sub(l.lastSweep) < l.window {
		return
	}
	l.lastSweep = now
	for key, events := range l.hits {
		if len(l.prune(events, now)) == 0 {
			delete(l.hits, key)
		}
	}
}

// sweepFixed removes ended windows, at most once per fixedSweepEvery.
func (l *Limiter) sweepFixed(now time.Time) {
	if now.Sub(l.lastSweep) < fixedSweepEvery {
		return
	}
	l.lastSweep = now
	for k, b := range l.buckets {
		if !now.Before(b.resetAt) {
			delete(l.buckets, k)
		}
	}
}
