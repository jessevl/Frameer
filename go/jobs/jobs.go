// @file jobs.go
// @description Durable background job queue on the app's `jobs` collection: registry, enqueue with deduplication, retries with backoff, restart recovery, an optional deadline per run and an optional slot kept free of background work.
// Used by: each app's internal/jobs (Drift, Harbour), which binds the kit to its Config.
//
// Jobs are rows, so they survive restarts. A job is claimed by flipping `pending` to `running` in one statement; the
// worker pool never exceeds the workers given to New in total and `Options.Concurrency` per job type.
//
// The `jobs` table is the app's (its migration): id, created, updated, the scope column (Config.Scope), type, target,
// payload, state (pending, running, done, failed), attempts, runAfter and error, with a unique index on pending
// (type, target).
package jobs

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"sort"
	"sync"
	"time"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// Config is what differs between apps.
type Config struct {
	// Scope is the column of the jobs table that says whom a job is for: "workspace" (Drift) or "owner" (Harbour).
	// Spec.Scope is written to it and Job.Scope read from it. Required.
	Scope string
	// KeepSlot makes background types (a negative Priority) share all slots but one, so the jobs a person waits for
	// always find one (Harbour: sending mail never queues behind connector checks). With a single worker there is
	// nothing to keep back. Off, a negative Priority only orders (Drift).
	KeepSlot bool
	// AfterRun runs after every handler returns, once its slot is free (Drift: memory.ReleaseSoon). Optional.
	AfterRun func()
}

// Handler runs one job. Returning an error schedules a retry (or fails the job after MaxAttempts).
type Handler func(ctx context.Context, job Job) error

// Job is a claimed job as handlers see it.
type Job struct {
	ID      string
	Type    string
	Target  string
	Scope   string // the Config.Scope column: the workspace or the owner, may be empty
	Payload string // raw JSON, may be empty
	Attempt int    // 1 for the first run
}

// Options tune one job type.
type Options struct {
	// Concurrency is how many jobs of this type may run at once (default 1).
	Concurrency int
	// MaxAttempts is how often a failing job is tried before it is marked failed (default 3).
	MaxAttempts int
	// Priority orders types when several have work: higher runs first (default 0). With Config.KeepSlot, types below
	// zero are background work: together they never hold the last free slot (see claim).
	Priority int
	// Timeout is the deadline of one run: its context is cancelled after it (0 is none). A run that passes it fails as
	// any error does.
	Timeout time.Duration
}

// Spec describes a job to enqueue.
type Spec struct {
	// ID is optional; callers that must hand the job's id to a client choose it (a PocketBase record id).
	ID       string
	Type     string
	Target   string
	Scope    string // the Config.Scope column, optional
	Payload  string // raw JSON, optional
	RunAfter time.Time
}

type registration struct {
	handler Handler
	opts    Options
}

// Manager owns the registry and the worker pool of one app.
type Manager struct {
	app     core.App
	cfg     Config
	workers int

	// Tunables, replaced by tests.
	Now          func() time.Time
	PollInterval time.Duration
	BackoffBase  time.Duration

	mu       sync.Mutex
	handlers map[string]registration
	running  map[string]int // running jobs per type
	progress sync.Map       // job id -> Progress, see progress.go
	active   int            // running jobs in total
	behind   int            // running jobs of background types (Priority < 0), counted with Config.KeepSlot
	wake     chan struct{}
	wg       sync.WaitGroup
	cancel   context.CancelFunc
}

const storeKey = "frameer.jobs"

// New creates the manager and makes it reachable through Get. workers is the global concurrency cap.
func New(app core.App, workers int, cfg Config) *Manager {
	if workers < 1 {
		workers = 1
	}
	m := &Manager{
		app: app, cfg: cfg, workers: workers,
		Now: time.Now, PollInterval: 2 * time.Second, BackoffBase: 10 * time.Second,
		handlers: map[string]registration{}, running: map[string]int{}, wake: make(chan struct{}, 1),
	}
	app.Store().Set(storeKey, m)
	return m
}

// Get returns the manager created for the app, or nil.
func Get(app core.App) *Manager {
	m, _ := app.Store().Get(storeKey).(*Manager)
	return m
}

// Register adds the handler for a job type. Call before Start.
func (m *Manager) Register(jobType string, h Handler, opts Options) {
	if opts.Concurrency < 1 {
		opts.Concurrency = 1
	}
	if opts.MaxAttempts < 1 {
		opts.MaxAttempts = 3
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.handlers[jobType] = registration{handler: h, opts: opts}
}

// Timeout is the deadline of a registered job type's run (0 when it has none or the type is unknown).
func (m *Manager) Timeout(jobType string) time.Duration {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.handlers[jobType].opts.Timeout
}

// Enqueue adds a job to run at or after runAfter (zero means now). It reports whether a job was created:
// when a job with the same type and target is already pending, nothing happens and created is false.
func (m *Manager) Enqueue(ctx context.Context, jobType, target string, runAfter time.Time) (created bool, err error) {
	return m.EnqueueSpec(ctx, Spec{Type: jobType, Target: target, RunAfter: runAfter})
}

// EnqueueSpec is Enqueue with a scope and payload.
func (m *Manager) EnqueueSpec(ctx context.Context, s Spec) (bool, error) {
	return m.cfg.Enqueue(ctx, m.app, m.Now(), s, m.Poke)
}

// Enqueue inserts a job through any app (including a transaction app, so the job commits or rolls back with the
// caller's work). The unique index on pending (type, target) makes duplicates a no-op. poke, if given, wakes workers.
func (c Config) Enqueue(ctx context.Context, app core.App, now time.Time, s Spec, poke func()) (bool, error) {
	if s.Type == "" {
		return false, errors.New("jobs: empty job type")
	}
	runAfter := s.RunAfter
	if runAfter.IsZero() {
		runAfter = now
	}
	stamp := dbTime(now)
	res, err := app.DB().NewQuery(`INSERT INTO jobs (id, created, updated, ` + c.scope() + `, type, target, payload, state, attempts, runAfter, error)
		VALUES ({:id}, {:now}, {:now}, {:scope}, {:type}, {:target}, {:payload}, 'pending', 0, {:run}, '')
		ON CONFLICT DO NOTHING`).
		WithContext(ctx).
		Bind(dbx.Params{"id": idOf(s), "now": stamp, "scope": s.Scope, "type": s.Type, "target": s.Target,
			"payload": nullIfEmpty(s.Payload), "run": dbTime(runAfter)}).Execute()
	if err != nil {
		return false, fmt.Errorf("enqueue %s job for %q: %w", s.Type, s.Target, err)
	}
	n, _ := res.RowsAffected()
	if n > 0 && poke != nil {
		poke()
	}
	return n > 0, nil
}

// scope is the quoted scope column.
func (c Config) scope() string { return "[[" + c.Scope + "]]" }

// EnqueueNow queues the job, or, when one with the same type and target is already pending (maybe waiting for a later
// runAfter), moves it to now with the spec's payload. It is for "do this now" actions on work that is otherwise scheduled.
func (m *Manager) EnqueueNow(ctx context.Context, s Spec) error {
	created, err := m.EnqueueSpec(ctx, s)
	if err != nil || created {
		return err
	}
	now := m.Now()
	_, err = m.app.DB().NewQuery(`UPDATE jobs SET runAfter = {:now}, payload = {:payload}, updated = {:now} WHERE type = {:type} AND target = {:target} AND state = 'pending'`).
		WithContext(ctx).Bind(dbx.Params{"now": dbTime(now), "payload": nullIfEmpty(s.Payload), "type": s.Type, "target": s.Target}).Execute()
	if err != nil {
		return fmt.Errorf("move %s job for %q to now: %w", s.Type, s.Target, err)
	}
	m.Poke()
	return nil
}

// idOf returns the spec's chosen id, or a fresh one.
func idOf(s Spec) string {
	if s.ID != "" {
		return s.ID
	}
	return core.GenerateDefaultRandomId()
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// dbTime formats like PocketBase's date fields, which sort as text.
func dbTime(t time.Time) string { return t.UTC().Format("2006-01-02 15:04:05.000Z") }

// Poke wakes the workers so a new job starts without waiting for the next poll.
func (m *Manager) Poke() {
	select {
	case m.wake <- struct{}{}:
	default:
	}
}

// Start recovers jobs left running by a previous process and starts the dispatcher. A second Start while it runs
// does nothing: a second serve event (tests rebuild the router) must not start a second dispatcher.
func (m *Manager) Start(ctx context.Context) error {
	if m.cancel != nil {
		return nil
	}
	if _, err := m.app.DB().NewQuery("UPDATE jobs SET state = 'pending' WHERE state = 'running'").Execute(); err != nil {
		return fmt.Errorf("recover running jobs: %w", err)
	}
	ctx, m.cancel = context.WithCancel(ctx)
	m.wg.Add(1)
	go m.dispatch(ctx)
	return nil
}

// Stop stops claiming jobs and waits for running handlers to return (they see their context cancelled).
func (m *Manager) Stop() {
	if m.cancel != nil {
		m.cancel()
		m.cancel = nil
	}
	m.wg.Wait()
}

func (m *Manager) dispatch(ctx context.Context) {
	defer m.wg.Done()
	ticker := time.NewTicker(m.PollInterval)
	defer ticker.Stop()
	for {
		m.fill(ctx)
		select {
		case <-ctx.Done():
			return
		case <-m.wake:
		case <-ticker.C:
		}
	}
}

// fill starts jobs while there are free slots and due jobs.
func (m *Manager) fill(ctx context.Context) {
	for ctx.Err() == nil {
		job, reg, ok := m.claim(ctx)
		if !ok {
			return
		}
		m.wg.Add(1)
		go func() {
			defer m.wg.Done()
			m.run(ctx, job, reg)
		}()
	}
}

// background reports whether a type counts as background work for Config.KeepSlot.
func (m *Manager) background(opts Options) bool { return m.cfg.KeepSlot && opts.Priority < 0 }

// backgroundSlots is how many slots background types may hold together: all but one, so one slot always stays for
// the other jobs. With a single worker there is nothing to keep back.
func (m *Manager) backgroundSlots() int { return max(m.workers-1, 1) }

// claim reserves a slot and the next due job of the highest-priority type that has capacity.
func (m *Manager) claim(ctx context.Context) (Job, registration, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.active >= m.workers {
		return Job{}, registration{}, false
	}

	// One indexed probe answers the common idle poll; without it every tick asked once per job type (about two dozen).
	var due int
	if err := m.app.DB().NewQuery(`SELECT 1 FROM jobs WHERE state = 'pending' AND runAfter <= {:now} LIMIT 1`).
		WithContext(ctx).Bind(dbx.Params{"now": dbTime(m.Now())}).Row(&due); err != nil {
		if err != sql.ErrNoRows && ctx.Err() == nil {
			log.Printf("[jobs] probe: %v", err)
		}
		return Job{}, registration{}, false
	}

	types := make([]string, 0, len(m.handlers))
	for t, r := range m.handlers {
		if m.running[t] >= r.opts.Concurrency {
			continue
		}
		if m.background(r.opts) && m.behind >= m.backgroundSlots() {
			continue
		}
		types = append(types, t)
	}
	sort.Slice(types, func(i, j int) bool {
		a, b := m.handlers[types[i]].opts.Priority, m.handlers[types[j]].opts.Priority
		if a != b {
			return a > b
		}
		return types[i] < types[j]
	})

	for _, t := range types {
		job, ok, err := m.claimNext(ctx, t)
		if err != nil {
			if ctx.Err() == nil { // shutting down is not an error
				log.Printf("[jobs] claim %s: %v", t, err)
			}
			continue
		}
		if ok {
			m.running[t]++
			m.active++
			if m.background(m.handlers[t].opts) {
				m.behind++
			}
			return job, m.handlers[t], true
		}
	}
	return Job{}, registration{}, false
}

// claimNext flips the oldest due pending job of the type to running.
func (m *Manager) claimNext(ctx context.Context, jobType string) (Job, bool, error) {
	var row struct {
		ID       string `db:"id"`
		Target   string `db:"target"`
		Scope    string `db:"scope"`
		Payload  string `db:"payload"`
		Attempts int    `db:"attempts"`
	}
	now := dbTime(m.Now())
	err := m.app.DB().NewQuery(`SELECT id, target, COALESCE(` + m.cfg.scope() + `, '') AS scope, COALESCE(payload, '') AS payload, attempts FROM jobs
		WHERE state = 'pending' AND type = {:type} AND runAfter <= {:now} ORDER BY runAfter, id LIMIT 1`).
		WithContext(ctx).Bind(dbx.Params{"type": jobType, "now": now}).One(&row)
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, false, nil
	}
	if err != nil {
		return Job{}, false, err
	}
	res, err := m.app.DB().NewQuery(`UPDATE jobs SET state = 'running', attempts = attempts + 1, updated = {:now} WHERE id = {:id} AND state = 'pending'`).
		WithContext(ctx).Bind(dbx.Params{"now": now, "id": row.ID}).Execute()
	if err != nil {
		return Job{}, false, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return Job{}, false, nil
	}
	return Job{ID: row.ID, Type: jobType, Target: row.Target, Scope: row.Scope, Payload: row.Payload, Attempt: row.Attempts + 1}, true, nil
}

// run executes the handler, records the outcome, and frees the slot.
func (m *Manager) run(ctx context.Context, job Job, reg registration) {
	err := safely(func() error {
		hctx := ctx
		if reg.opts.Timeout > 0 {
			var cancel context.CancelFunc
			hctx, cancel = context.WithTimeout(ctx, reg.opts.Timeout)
			defer cancel()
		}
		return reg.handler(hctx, job)
	})

	m.mu.Lock()
	m.running[job.Type]--
	m.active--
	if m.background(reg.opts) {
		m.behind--
	}
	m.mu.Unlock()
	defer m.Poke() // a slot is free: look for more work
	if m.cfg.AfterRun != nil {
		m.cfg.AfterRun()
	}

	if ctx.Err() != nil && err != nil {
		// Shutting down mid-job: leave it running so Start recovers it.
		return
	}
	if err := m.finish(job, reg, err); err != nil {
		log.Printf("[jobs] record result of %s %s: %v", job.Type, job.ID, err)
	}
	m.forget(job.ID)
}

func (m *Manager) finish(job Job, reg registration, runErr error) error {
	now := m.Now()
	switch {
	case runErr == nil:
		_, err := m.app.DB().NewQuery("UPDATE jobs SET state = 'done', error = '', updated = {:now} WHERE id = {:id}").
			Bind(dbx.Params{"now": dbTime(now), "id": job.ID}).Execute()
		return err
	case job.Attempt >= reg.opts.MaxAttempts:
		log.Printf("[jobs] %s %s failed for good after %d attempts: %v", job.Type, job.Target, job.Attempt, runErr)
		_, err := m.app.DB().NewQuery("UPDATE jobs SET state = 'failed', error = {:err}, updated = {:now} WHERE id = {:id}").
			Bind(dbx.Params{"err": truncate(runErr.Error(), 2000), "now": dbTime(now), "id": job.ID}).Execute()
		return err
	default:
		retryAt := now.Add(m.backoff(job.Attempt))
		_, err := m.app.DB().NewQuery("UPDATE jobs SET state = 'pending', error = {:err}, runAfter = {:run}, updated = {:now} WHERE id = {:id}").
			Bind(dbx.Params{"err": truncate(runErr.Error(), 2000), "run": dbTime(retryAt), "now": dbTime(now), "id": job.ID}).Execute()
		return err
	}
}

// backoff doubles with every failed attempt: base, 2*base, 4*base, ...
func (m *Manager) backoff(attempt int) time.Duration {
	return m.BackoffBase << min(attempt-1, 16)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}

// safely turns a panic in a handler into an error.
func safely(fn func() error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("job panicked: %v", r)
		}
	}()
	return fn()
}

// Prune deletes finished jobs older than the cutoffs: done after a day, failed after a month.
func (m *Manager) Prune() error {
	now := m.Now()
	_, err := m.app.DB().NewQuery(`DELETE FROM jobs WHERE (state = 'done' AND updated < {:done}) OR (state = 'failed' AND updated < {:failed})`).
		Bind(dbx.Params{"done": dbTime(now.Add(-24 * time.Hour)), "failed": dbTime(now.Add(-30 * 24 * time.Hour))}).Execute()
	return err
}
