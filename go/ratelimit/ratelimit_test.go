// @file ratelimit_test.go
// @description Tests both window designs with a fake clock (limit, expiry, key isolation, sweeping, what Check and Wait
// say), the persisted windows across a restart for both, the shutdown registry, the 429 answer and the failed
// sign-in budget.
package ratelimit

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/testkit"
)

var harness = &testkit.Harness{Name: "frameer-ratelimit", RemoteAddr: "192.168.1.10:40000"}

func newApp(t *testing.T) core.App {
	t.Helper()
	app := harness.NewApp(t)
	if err := CreateTable(app); err != nil {
		t.Fatal(err)
	}
	if err := CreateTable(app); err != nil { // idempotent, as the migrations need
		t.Fatal(err)
	}
	return app
}

func clock(l *Limiter, now *time.Time) { l.now = func() time.Time { return *now } }

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func TestRateLimiter(t *testing.T) {
	now := t0
	l := New(3, time.Minute)
	clock(l, &now)

	for i := 0; i < 3; i++ {
		if !l.Allow("a") {
			t.Fatalf("event %d should be allowed", i+1)
		}
	}
	if l.Allow("a") {
		t.Fatal("the 4th event inside the window must be rejected")
	}
	if !l.Allow("b") {
		t.Fatal("keys are independent")
	}

	now = now.Add(59 * time.Second)
	if l.Allow("a") {
		t.Fatal("still inside the window")
	}
	now = now.Add(2 * time.Second)
	if !l.Allow("a") {
		t.Fatal("the window has passed")
	}
}

func TestRateLimiterSweepsStaleKeys(t *testing.T) {
	now := t0
	l := New(1, time.Minute)
	clock(l, &now)

	for _, key := range []string{"a", "b", "c"} {
		l.Allow(key)
	}
	now = now.Add(2 * time.Minute)
	l.Allow("d")
	if len(l.hits) != 1 {
		t.Fatalf("stale keys should be swept, %d keys remain", len(l.hits))
	}
}

func TestSlidingCheckAndWait(t *testing.T) {
	now := t0
	l := New(2, time.Minute)
	clock(l, &now)

	if ok, rem, _ := l.Check("k"); !ok || rem != 1 {
		t.Fatalf("first: %v %d", ok, rem)
	}
	now = now.Add(20 * time.Second)
	if ok, rem, _ := l.Check("k"); !ok || rem != 0 {
		t.Fatalf("second: %v %d", ok, rem)
	}
	if w := l.Wait("k"); w != 40*time.Second {
		t.Fatalf("wait %v, want until the oldest event leaves", w)
	}
	if ok, rem, wait := l.Check("k"); ok || rem != 0 || wait != 40*time.Second {
		t.Fatalf("third: %v %d %v", ok, rem, wait)
	}
	if l.Wait("other") != 0 {
		t.Fatal("an unknown key waits")
	}
	now = now.Add(40 * time.Second)
	if l.Wait("k") != 0 {
		t.Fatal("one event left the window, so one more is allowed")
	}
	if ok, _, _ := l.Check("k"); !ok {
		t.Fatal("refused after the oldest event left")
	}
	if l.Wait("k") != 20*time.Second {
		t.Fatalf("a sliding window frees one event at a time: %v", l.Wait("k"))
	}
}

func TestWindowAllowsMaxThenRefusesUntilItEnds(t *testing.T) {
	l := NewFixed(3, time.Minute)
	now := time.Now()
	clock(l, &now)
	for i := 0; i < 3; i++ {
		if ok, rem, _ := l.Check("k"); !ok || rem != 2-i {
			t.Fatalf("event %d: %v %d", i, ok, rem)
		}
	}
	if ok, _, wait := l.Check("k"); ok || wait <= 0 {
		t.Fatal("the fourth must be refused with a wait")
	}
	if l.Wait("k") <= 0 || l.Wait("other") != 0 {
		t.Fatal("Wait")
	}
	now = now.Add(time.Minute)
	if ok, _, _ := l.Check("k"); !ok {
		t.Fatal("a new window must allow again")
	}
}

func TestFixedWindowEndsAtOnceAndSweeps(t *testing.T) {
	now := t0
	l := NewFixed(2, time.Minute)
	clock(l, &now)
	l.Allow("k")
	now = now.Add(50 * time.Second)
	l.Allow("k")
	if ok, _, wait := l.Check("k"); ok || wait != 10*time.Second {
		t.Fatalf("refused until the window that began with the first event ends: %v %v", ok, wait)
	}
	now = now.Add(10 * time.Second)
	if l.Wait("k") != 0 {
		t.Fatal("the window ended")
	}
	for i := 0; i < 2; i++ {
		if ok, _, _ := l.Check("k"); !ok {
			t.Fatalf("the whole budget comes back at once, event %d refused", i)
		}
	}
	now = now.Add(fixedSweepEvery + time.Minute)
	l.Allow("fresh")
	if len(l.buckets) != 1 {
		t.Fatalf("ended windows should be swept, %d remain", len(l.buckets))
	}
}

func TestRateLimiterSurvivesRestart(t *testing.T) {
	app := newApp(t)
	now := t0

	first := New(2, time.Minute)
	clock(first, &now)
	if err := first.Persist(app, "t"); err != nil {
		t.Fatal(err)
	}
	first.Allow("a")
	first.Allow("a")
	if err := first.Flush(); err != nil {
		t.Fatal(err)
	}

	later := now.Add(30 * time.Second)
	second := New(2, time.Minute)
	clock(second, &later)
	if err := second.Persist(app, "t"); err != nil {
		t.Fatal(err)
	}
	if second.Allow("a") {
		t.Error("the window was reset by the restart")
	}
	if !second.Allow("b") {
		t.Error("another key must stay free")
	}

	much := now.Add(2 * time.Minute)
	third := New(2, time.Minute)
	clock(third, &much)
	if err := third.Persist(app, "t"); err != nil {
		t.Fatal(err)
	}
	if !third.Allow("a") {
		t.Error("an expired window blocked a client")
	}

	other := New(2, time.Minute)
	clock(other, &now)
	if err := other.Persist(app, "other"); err != nil {
		t.Fatal(err)
	}
	if !other.Allow("a") {
		t.Error("buckets are independent")
	}
}

func TestFixedWindowSurvivesRestartExactly(t *testing.T) {
	app := newApp(t)
	now := t0
	first := NewFixed(2, time.Minute)
	clock(first, &now)
	if err := first.Persist(app, "f"); err != nil {
		t.Fatal(err)
	}
	first.Allow("a")
	now = now.Add(20 * time.Second)
	first.Allow("a")
	if err := first.Flush(); err != nil {
		t.Fatal(err)
	}

	later := now.Add(10 * time.Second) // 30 s into the window
	second := NewFixed(2, time.Minute)
	clock(second, &later)
	if err := second.Persist(app, "f"); err != nil {
		t.Fatal(err)
	}
	if ok, _, wait := second.Check("a"); ok || wait != 30*time.Second {
		t.Fatalf("the reloaded window ends where it did: %v %v", ok, wait)
	}
}

func TestFlushAllWritesRegisteredLimiters(t *testing.T) {
	app := newApp(t)
	l, err := Persistent(app, "auth", New(5, time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	l.Allow("1.2.3.4") // the first write waits for flushEvery, so nothing is stored yet
	var n int
	if err := app.DB().NewQuery("SELECT count(*) FROM rate_limits").Row(&n); err != nil || n != 0 {
		t.Fatalf("rows before FlushAll: %d %v", n, err)
	}
	extra := &countingFlusher{}
	Register(app, extra)
	FlushAll(app)
	if err := app.DB().NewQuery("SELECT count(*) FROM rate_limits WHERE bucket = 'auth'").Row(&n); err != nil || n != 1 {
		t.Fatalf("rows after FlushAll: %d %v", n, err)
	}
	if extra.n != 1 {
		t.Fatal("an app's own flusher was not called")
	}
	FlushAll(app)
	if extra.n != 1 {
		t.Fatal("FlushAll forgets the app's flushers")
	}
}

type countingFlusher struct{ n int }

func (c *countingFlusher) Flush() error { c.n++; return nil }

func TestFlushWithoutPersistIsANoOp(t *testing.T) {
	l := New(1, time.Minute)
	l.Allow("a")
	if err := l.Flush(); err != nil {
		t.Fatal(err)
	}
}

func TestTooManySetsRetryAfter(t *testing.T) {
	for wait, want := range map[time.Duration]string{
		0: "1", time.Millisecond: "1", time.Second: "1", 1500 * time.Millisecond: "2", 59*time.Second + time.Millisecond: "60",
	} {
		if got := RetryAfter(wait); got != want {
			t.Errorf("RetryAfter(%v) = %s, want %s", wait, got, want)
		}
	}
	rec := httptest.NewRecorder()
	e := &core.RequestEvent{}
	e.Response = rec
	e.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	err := TooMany(e, 2500*time.Millisecond, "Too many requests. Please try again later.")
	apiErr, ok := err.(*router.ApiError)
	if !ok || apiErr.Status != http.StatusTooManyRequests || apiErr.Message != "Too many requests. Please try again later." {
		t.Fatalf("answer %#v", err)
	}
	if rec.Header().Get("Retry-After") != "3" {
		t.Fatalf("Retry-After %q", rec.Header().Get("Retry-After"))
	}
}

func TestAuthFailuresBlockAfterTheBudget(t *testing.T) {
	a := NewAuthFailures()
	for i := 0; i < AuthFailuresPerWindow-1; i++ {
		a.Record("c")
	}
	if a.Wait("c") != 0 {
		t.Fatal("blocked one failure early")
	}
	a.Record("c")
	if a.Wait("c") <= 0 || a.Wait("d") != 0 {
		t.Fatal("budget")
	}
	if a.Limiter() == nil || !a.Limiter().fixed {
		t.Fatal("the budget is a fixed window")
	}
}
