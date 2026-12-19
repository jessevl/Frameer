// @file jobs_test.go
// @description Tests the job queue with fake handlers: run, dedupe, retry with backoff, give up, recover after a restart, priority and concurrency limits, the slot background jobs leave free (Config.KeepSlot, and not without it), the deadline of a run, AfterRun, EnqueueNow, the scope column and the status route.
package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/testkit"
)

var harness = &testkit.Harness{Name: "frameer-jobs", RemoteAddr: "192.168.1.10:40000"}

// createJobs makes the jobs collection the way the apps' migrations do, with the scope column named by cfg.
func createJobs(t testing.TB, app core.App, cfg Config) {
	t.Helper()
	c := core.NewBaseCollection("jobs")
	c.Fields.Add(
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
		&core.TextField{Name: cfg.Scope},
		&core.TextField{Name: "type", Required: true, Max: 100},
		&core.TextField{Name: "target", Max: 200},
		&core.JSONField{Name: "payload", MaxSize: 100_000},
		&core.SelectField{Name: "state", Required: true, MaxSelect: 1, Values: []string{"pending", "running", "done", "failed"}},
		&core.NumberField{Name: "attempts", OnlyInt: true},
		&core.DateField{Name: "runAfter"},
		&core.TextField{Name: "error", Max: 2_000},
	)
	c.AddIndex("idx_jobs_claim", false, "state, runAfter", "")
	c.AddIndex("idx_jobs_pending_unique", true, "type, target", "state = 'pending'")
	if err := app.Save(c); err != nil {
		t.Fatalf("create jobs: %v", err)
	}
}

var owners = Config{Scope: "owner", KeepSlot: true}

func newManagerWith(t *testing.T, workers int, cfg Config) *Manager {
	t.Helper()
	app := harness.NewApp(t)
	createJobs(t, app, cfg)
	m := New(app, workers, cfg)
	m.PollInterval = 20 * time.Millisecond
	m.BackoffBase = 10 * time.Millisecond
	return m
}

func newManager(t *testing.T, workers int) *Manager { return newManagerWith(t, workers, owners) }

func start(t *testing.T, m *Manager) {
	t.Helper()
	if err := m.Start(context.Background()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Stop)
}

func state(t *testing.T, m *Manager, target string) (st string, attempts int, errMsg string) {
	t.Helper()
	var row struct {
		State    string `db:"state"`
		Attempts int    `db:"attempts"`
		Error    string `db:"error"`
	}
	if err := m.app.DB().NewQuery("SELECT state, attempts, error FROM jobs WHERE target = {:t} ORDER BY created DESC LIMIT 1").Bind(dbx.Params{"t": target}).One(&row); err != nil {
		t.Fatal(err)
	}
	return row.State, row.Attempts, row.Error
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestJobRuns(t *testing.T) {
	for _, cfg := range []Config{{Scope: "workspace"}, owners} {
		t.Run(cfg.Scope, func(t *testing.T) {
			m := newManagerWith(t, 2, cfg)
			var got atomic.Value
			m.Register("thumbnail", func(_ context.Context, j Job) error {
				got.Store(j)
				return nil
			}, Options{})
			start(t, m)

			created, err := m.EnqueueSpec(context.Background(), Spec{Type: "thumbnail", Target: "abc", Scope: "s1", Payload: `{"x":1}`})
			if err != nil || !created {
				t.Fatalf("created=%v err=%v", created, err)
			}
			waitFor(t, "the job to finish", func() bool { s, _, _ := state(t, m, "abc"); return s == "done" })

			job := got.Load().(Job)
			if job.Type != "thumbnail" || job.Target != "abc" || job.Attempt != 1 || job.Payload != `{"x":1}` || job.Scope != "s1" {
				t.Errorf("job = %+v", job)
			}
			var scope string
			_ = m.app.DB().NewQuery("SELECT [[" + cfg.Scope + "]] FROM jobs WHERE target = 'abc'").Row(&scope)
			if scope != "s1" {
				t.Errorf("%s column = %q", cfg.Scope, scope)
			}
		})
	}
}

func TestEnqueueDeduplicatesPendingJobs(t *testing.T) {
	m := newManager(t, 1)
	ctx := context.Background()
	later := time.Now().Add(time.Hour)

	first, _ := m.Enqueue(ctx, "gc", "sha1", later)
	again, err := m.Enqueue(ctx, "gc", "sha1", later)
	if err != nil || !first || again {
		t.Fatalf("first=%v again=%v err=%v", first, again, err)
	}
	if other, _ := m.Enqueue(ctx, "gc", "sha2", later); !other {
		t.Error("a different target is a different job")
	}
	if other, _ := m.Enqueue(ctx, "purge", "sha1", later); !other {
		t.Error("a different type is a different job")
	}
	var n int
	_ = m.app.DB().NewQuery("SELECT COUNT(*) FROM jobs").Row(&n)
	if n != 3 {
		t.Errorf("%d jobs, want 3", n)
	}

	// Once the job is running, the same work may be queued again.
	m.Register("gc", func(ctx context.Context, _ Job) error { <-ctx.Done(); return ctx.Err() }, Options{})
	_, _ = m.app.DB().NewQuery("UPDATE jobs SET state = 'running' WHERE type = 'gc' AND target = 'sha1'").Execute()
	if again, _ := m.Enqueue(ctx, "gc", "sha1", later); !again {
		t.Error("a running job must not block a new pending one")
	}
}

func TestEnqueueRefusesAnEmptyType(t *testing.T) {
	m := newManager(t, 1)
	if _, err := m.Enqueue(context.Background(), "", "t", time.Time{}); err == nil || err.Error() != "jobs: empty job type" {
		t.Errorf("err = %v", err)
	}
}

func TestEnqueueNowMovesAPendingJobToNow(t *testing.T) {
	m := newManager(t, 1)
	ran := make(chan Job, 2)
	m.Register("compass", func(_ context.Context, j Job) error { ran <- j; return nil }, Options{})
	start(t, m)
	ctx := context.Background()
	if _, err := m.EnqueueSpec(ctx, Spec{Type: "compass", Target: "ws", Payload: `{"night":true}`, RunAfter: time.Now().Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if err := m.EnqueueNow(ctx, Spec{Type: "compass", Target: "ws", Payload: `{"now":true}`}); err != nil {
		t.Fatal(err)
	}
	select {
	case j := <-ran:
		if j.Payload != `{"now":true}` {
			t.Errorf("payload = %s", j.Payload)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the job was not moved to now")
	}
	var n int
	_ = m.app.DB().NewQuery("SELECT COUNT(*) FROM jobs").Row(&n)
	if n != 1 {
		t.Errorf("%d jobs, want the one moved", n)
	}
	// With nothing pending, EnqueueNow queues a new job.
	if err := m.EnqueueNow(ctx, Spec{Type: "compass", Target: "ws2"}); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the new job", func() bool { s, _, _ := state(t, m, "ws2"); return s == "done" })
}

func TestRetriesWithBackoffThenGivesUp(t *testing.T) {
	m := newManager(t, 1)
	var calls []time.Time
	var mu sync.Mutex
	m.BackoffBase = 60 * time.Millisecond
	m.Register("flaky", func(_ context.Context, j Job) error {
		mu.Lock()
		calls = append(calls, time.Now())
		mu.Unlock()
		return errors.New("boom " + string(rune('0'+j.Attempt)))
	}, Options{MaxAttempts: 3})
	start(t, m)

	_, _ = m.Enqueue(context.Background(), "flaky", "t", time.Time{})
	waitFor(t, "the job to fail for good", func() bool { s, _, _ := state(t, m, "t"); return s == "failed" })

	mu.Lock()
	defer mu.Unlock()
	if len(calls) != 3 {
		t.Fatalf("handler ran %d times, want 3", len(calls))
	}
	if gap1, gap2 := calls[1].Sub(calls[0]), calls[2].Sub(calls[1]); gap1 < 55*time.Millisecond || gap2 < 115*time.Millisecond {
		t.Errorf("backoff did not double: gaps %v then %v", gap1, gap2)
	}
	if _, attempts, msg := state(t, m, "t"); attempts != 3 || msg != "boom 3" {
		t.Errorf("attempts %d, error %q", attempts, msg)
	}
}

func TestRecoversFromHandlerPanics(t *testing.T) {
	m := newManager(t, 1)
	m.Register("panicky", func(context.Context, Job) error { panic("kaput") }, Options{MaxAttempts: 1})
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "panicky", "p", time.Time{})
	waitFor(t, "failure", func() bool { s, _, _ := state(t, m, "p"); return s == "failed" })
	if _, _, msg := state(t, m, "p"); msg != "job panicked: kaput" {
		t.Errorf("error = %q", msg)
	}
}

func TestJobsLeftRunningAreRecoveredOnStart(t *testing.T) {
	m := newManager(t, 1)
	_, _ = m.Enqueue(context.Background(), "work", "orphan", time.Time{})
	// Simulate a crash: the job was claimed but never finished.
	_, _ = m.app.DB().NewQuery("UPDATE jobs SET state = 'running', attempts = 1").Execute()

	ran := make(chan Job, 1)
	m.Register("work", func(_ context.Context, j Job) error { ran <- j; return nil }, Options{})
	start(t, m)

	select {
	case j := <-ran:
		if j.Attempt != 2 {
			t.Errorf("attempt = %d, want the recovered job to count as attempt 2", j.Attempt)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the recovered job never ran")
	}
}

func TestASecondStartDoesNothing(t *testing.T) {
	m := newManager(t, 1)
	gate := make(chan struct{})
	started := make(chan struct{}, 1)
	m.Register("long", func(context.Context, Job) error { started <- struct{}{}; <-gate; return nil }, Options{})
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "long", "l", time.Time{})
	<-started
	// A second Start must not recover (re-queue) the job that runs now, nor start a second dispatcher.
	if err := m.Start(context.Background()); err != nil {
		t.Fatal(err)
	}
	if s, _, _ := state(t, m, "l"); s != "running" {
		t.Errorf("state after a second Start = %s", s)
	}
	close(gate)
	waitFor(t, "the job", func() bool { s, _, _ := state(t, m, "l"); return s == "done" })
}

func TestFutureJobsWait(t *testing.T) {
	m := newManager(t, 1)
	var ran atomic.Bool
	m.Register("later", func(context.Context, Job) error { ran.Store(true); return nil }, Options{})
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "later", "x", time.Now().Add(150*time.Millisecond))
	time.Sleep(60 * time.Millisecond)
	if ran.Load() {
		t.Fatal("the job ran before its time")
	}
	waitFor(t, "the delayed job", ran.Load)
}

func TestConcurrencyLimits(t *testing.T) {
	m := newManager(t, 3) // global cap 3
	var cur, peak atomic.Int32
	gate := make(chan struct{})
	track := func(c *atomic.Int32, p *atomic.Int32) {
		n := c.Add(1)
		for {
			old := p.Load()
			if n <= old || p.CompareAndSwap(old, n) {
				break
			}
		}
	}
	var curA, peakA, curB, peakB atomic.Int32
	m.Register("a", func(context.Context, Job) error {
		track(&curA, &peakA)
		track(&cur, &peak)
		<-gate
		curA.Add(-1)
		cur.Add(-1)
		return nil
	}, Options{Concurrency: 2})
	m.Register("b", func(context.Context, Job) error {
		track(&curB, &peakB)
		track(&cur, &peak)
		<-gate
		curB.Add(-1)
		cur.Add(-1)
		return nil
	}, Options{Concurrency: 5})
	start(t, m)

	for i := 0; i < 4; i++ {
		_, _ = m.Enqueue(context.Background(), "a", "a"+string(rune('0'+i)), time.Time{})
		_, _ = m.Enqueue(context.Background(), "b", "b"+string(rune('0'+i)), time.Time{})
	}
	waitFor(t, "workers to fill up", func() bool { return cur.Load() == 3 })
	time.Sleep(100 * time.Millisecond) // give a wrongly permissive pool the chance to overshoot
	if cur.Load() != 3 {
		t.Errorf("%d jobs running, the global cap is 3", cur.Load())
	}
	close(gate)
	waitFor(t, "all jobs to finish", func() bool {
		var n int
		_ = m.app.DB().NewQuery("SELECT COUNT(*) FROM jobs WHERE state = 'done'").Row(&n)
		return n == 8
	})
	if peak.Load() > 3 || peakA.Load() > 2 {
		t.Errorf("peak total %d (cap 3), peak of type a %d (cap 2)", peak.Load(), peakA.Load())
	}
}

func TestHigherPriorityTypesRunFirst(t *testing.T) {
	m := newManager(t, 1)
	var mu sync.Mutex
	var order []string
	record := func(name string) Handler {
		return func(context.Context, Job) error { mu.Lock(); order = append(order, name); mu.Unlock(); return nil }
	}
	m.Register("low", record("low"), Options{Priority: 0})
	m.Register("high", record("high"), Options{Priority: 10})
	for _, typ := range []string{"low", "high"} {
		_, _ = m.Enqueue(context.Background(), typ, "t", time.Time{})
	}
	start(t, m)
	waitFor(t, "both jobs", func() bool { mu.Lock(); defer mu.Unlock(); return len(order) == 2 })
	if order[0] != "high" {
		t.Errorf("order = %v", order)
	}
}

func TestPruneRemovesOldFinishedJobs(t *testing.T) {
	m := newManager(t, 1)
	old := dbTime(m.Now().Add(-48 * time.Hour))
	veryOld := dbTime(m.Now().Add(-40 * 24 * time.Hour))
	for _, row := range [][3]string{{"d-old", "done", old}, {"d-new", "done", dbTime(m.Now())}, {"f-old", "failed", old}, {"f-vold", "failed", veryOld}, {"p-old", "pending", veryOld}} {
		_, err := m.app.DB().NewQuery(`INSERT INTO jobs (id, type, target, state, created, updated, runAfter) VALUES ({:id}, 'gc', {:id}, {:state}, {:t}, {:t}, {:t})`).
			Bind(dbx.Params{"id": row[0], "state": row[1], "t": row[2]}).Execute()
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := m.Prune(); err != nil {
		t.Fatal(err)
	}
	var left []string
	_ = m.app.DB().NewQuery("SELECT id FROM jobs ORDER BY id").Column(&left)
	if len(left) != 3 || left[0] != "d-new" || left[1] != "f-old" || left[2] != "p-old" {
		t.Errorf("left = %v", left)
	}
}

func TestEnqueueInsideATransactionRollsBackWithIt(t *testing.T) {
	m := newManager(t, 1)
	errRollback := errors.New("rollback")
	err := m.app.RunInTransaction(func(tx core.App) error {
		if _, err := owners.Enqueue(context.Background(), tx, time.Now(), Spec{Type: "gc", Target: "t"}, nil); err != nil {
			return err
		}
		return errRollback
	})
	if !errors.Is(err, errRollback) {
		t.Fatal(err)
	}
	var n int
	_ = m.app.DB().NewQuery("SELECT COUNT(*) FROM jobs").Row(&n)
	if n != 0 {
		t.Fatalf("%d jobs survived the rollback", n)
	}
}

func TestEnqueuePokesOnlyWhenItCreated(t *testing.T) {
	m := newManager(t, 1)
	pokes := 0
	poke := func() { pokes++ }
	for range 2 {
		if _, err := owners.Enqueue(context.Background(), m.app, time.Now(), Spec{Type: "gc", Target: "t"}, poke); err != nil {
			t.Fatal(err)
		}
	}
	if pokes != 1 {
		t.Errorf("%d pokes, want 1", pokes)
	}
}

func TestEveryRegistersACronJob(t *testing.T) {
	m := newManager(t, 1)
	Every(m.app, "frameer_test_job", "0 * * * *", func() error { return nil })
	found := false
	for _, j := range m.app.Cron().Jobs() {
		found = found || j.Id() == "frameer_test_job"
	}
	if !found {
		t.Fatal("the scheduled task is missing")
	}
}

// KeepSlot (Harbour): background types never hold the last free slot.
func TestBackgroundJobsLeaveASlotFree(t *testing.T) {
	m := newManager(t, 2)
	gate := make(chan struct{})
	var running atomic.Int32
	m.Register("connector-sync", func(context.Context, Job) error {
		running.Add(1)
		<-gate
		running.Add(-1)
		return nil
	}, Options{Concurrency: 2, Priority: -1})
	sent := make(chan struct{}, 1)
	m.Register("mail-send", func(context.Context, Job) error { sent <- struct{}{}; return nil }, Options{Priority: 10})
	start(t, m)
	defer close(gate)
	for _, target := range []string{"c1", "c2", "c3"} {
		_, _ = m.Enqueue(context.Background(), "connector-sync", target, time.Time{})
	}
	waitFor(t, "a check to run", func() bool { return running.Load() == 1 })
	time.Sleep(100 * time.Millisecond) // a pool that let checks take both workers would start a second one here
	if n := running.Load(); n != 1 {
		t.Fatalf("%d checks hold the two workers", n)
	}
	_, _ = m.Enqueue(context.Background(), "mail-send", "m1", time.Time{})
	select {
	case <-sent:
	case <-time.After(5 * time.Second):
		t.Fatal("mail-send waited behind the connector checks")
	}
}

// Without KeepSlot (Drift), a negative priority only orders: background types may take every slot.
func TestWithoutKeepSlotBackgroundJobsTakeEverySlot(t *testing.T) {
	m := newManagerWith(t, 2, Config{Scope: "workspace"})
	gate := make(chan struct{})
	var running atomic.Int32
	m.Register("faces", func(context.Context, Job) error {
		running.Add(1)
		<-gate
		running.Add(-1)
		return nil
	}, Options{Concurrency: 2, Priority: -15})
	start(t, m)
	defer close(gate)
	for _, target := range []string{"f1", "f2"} {
		_, _ = m.Enqueue(context.Background(), "faces", target, time.Time{})
	}
	waitFor(t, "both jobs to run", func() bool { return running.Load() == 2 })
}

func TestOneWorkerStillRunsBackgroundJobs(t *testing.T) {
	m := newManager(t, 1)
	m.Register("connector-sync", func(context.Context, Job) error { return nil }, Options{Priority: -1})
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "connector-sync", "c1", time.Time{})
	waitFor(t, "the check", func() bool { s, _, _ := state(t, m, "c1"); return s == "done" })
}

func TestTimeoutCancelsARun(t *testing.T) {
	m := newManager(t, 1)
	m.Register("slow", func(ctx context.Context, _ Job) error {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(5 * time.Second):
			return nil
		}
	}, Options{MaxAttempts: 1, Timeout: 50 * time.Millisecond})
	if got := m.Timeout("slow"); got != 50*time.Millisecond {
		t.Errorf("Timeout = %v", got)
	}
	if got := m.Timeout("unknown"); got != 0 {
		t.Errorf("Timeout of an unknown type = %v", got)
	}
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "slow", "s1", time.Time{})
	waitFor(t, "the run to time out", func() bool { s, _, _ := state(t, m, "s1"); return s == "failed" })
	if _, _, msg := state(t, m, "s1"); !strings.Contains(msg, "deadline") {
		t.Errorf("error = %q", msg)
	}
}

func TestAfterRunRunsAfterEveryJob(t *testing.T) {
	var after atomic.Int32
	m := newManagerWith(t, 1, Config{Scope: "workspace", AfterRun: func() { after.Add(1) }})
	m.Register("ok", func(context.Context, Job) error { return nil }, Options{})
	m.Register("bad", func(context.Context, Job) error { return errors.New("no") }, Options{MaxAttempts: 1})
	start(t, m)
	_, _ = m.Enqueue(context.Background(), "ok", "a", time.Time{})
	_, _ = m.Enqueue(context.Background(), "bad", "b", time.Time{})
	waitFor(t, "both runs", func() bool { return after.Load() == 2 })
}

func TestStatusRoute(t *testing.T) {
	cfg := Config{Scope: "workspace"}
	s := harness.NewServer(t, func(app *tests.TestApp) {
		createJobs(t, app, cfg)
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			cfg.RegisterRoutes(se.Router, func(e *core.RequestEvent, job Row) error {
				switch {
				case job.Scope == "hidden":
					return NotFound()
				case job.Scope == "forbidden":
					return router.NewForbiddenError("Not yours.", nil)
				case job.Type != "copy" || job.State == "":
					return NotFound()
				}
				return nil
			})
			return se.Next()
		})
	})
	m := New(s.App, 1, cfg)
	ctx := context.Background()
	for _, spec := range []Spec{
		{ID: "job00000000000a", Type: "copy", Target: "t1", Scope: "ws", Payload: `{"total":4,"result":{"ids":["a"]}}`},
		{ID: "job00000000000b", Type: "copy", Target: "t2", Scope: "hidden"},
		{ID: "job00000000000c", Type: "copy", Target: "t3", Scope: "forbidden"},
		{ID: "job00000000000d", Type: "copy", Target: "t4", Scope: "ws", Payload: `{"total":3}`},
	} {
		if _, err := m.EnqueueSpec(ctx, spec); err != nil {
			t.Fatal(err)
		}
	}
	m.SetProgress("job00000000000a", 2, 4)
	_, _ = s.App.DB().NewQuery("UPDATE jobs SET state = 'done' WHERE id = 'job00000000000d'").Execute()

	read := func(id string) (int, Status) {
		rec := s.Get("/api/jobs/"+id, "")
		var st Status
		_ = json.Unmarshal(rec.Body.Bytes(), &st)
		return rec.Code, st
	}
	if code, st := read("job00000000000a"); code != http.StatusOK || st.Type != "copy" || st.State != "pending" || st.Done != 2 || st.Total != 4 || string(st.Result) != `{"ids":["a"]}` {
		t.Errorf("visible job: %d %+v", code, st)
	}
	if code, st := read("job00000000000d"); code != http.StatusOK || st.Done != 3 || st.Total != 3 {
		t.Errorf("a done job counts as all done: %d %+v", code, st)
	}
	for id, want := range map[string]int{"job00000000000b": http.StatusNotFound, "job00000000000c": http.StatusForbidden, "nothere00000000": http.StatusNotFound} {
		if code, _ := read(id); code != want {
			t.Errorf("%s: %d, want %d", id, code, want)
		}
	}
	if rec := s.Get("/api/jobs/nothere00000000", ""); !strings.Contains(rec.Body.String(), "Job not found") {
		t.Errorf("404 body = %s", rec.Body)
	}
}
