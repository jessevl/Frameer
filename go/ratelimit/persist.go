// @file persist.go
// @description Keeps a Limiter's windows in the `rate_limits` table so a restart does not reset them, and the
// registry that writes every limiter of an app on shutdown.
// Used by: the apps' server start (Persistent) and terminate hook (FlushAll); Drift's WebDAV limits register too.
//
// The in-memory map stays the only thing a request touches. A write goes out at most once per flushEvery, in its own
// goroutine, as one transaction that replaces the bucket's rows with bound parameters; Flush does the same
// synchronously for shutdown. A row holds the start of the window (sliding: the oldest event inside it) and the event
// count, so a sliding window reloaded can release a client early but never holds it longer than the window; a fixed
// window reloads exactly.
package ratelimit

import (
	"fmt"
	"log"
	"sync"
	"time"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// flushEvery is how often changed windows are written; a crash loses at most this much of the window.
const flushEvery = 5 * time.Second

// CreateTable creates the `rate_limits` table if it is missing: an app's migration calls it (Drift's 032f and
// Harbour's 003 made the same table).
func CreateTable(app core.App) error {
	if _, err := app.DB().NewQuery(`CREATE TABLE IF NOT EXISTS rate_limits (
		bucket      TEXT NOT NULL,
		key         TEXT NOT NULL,
		windowStart INTEGER NOT NULL,
		count       INTEGER NOT NULL,
		PRIMARY KEY (bucket, key)
	) WITHOUT ROWID`).Execute(); err != nil {
		return fmt.Errorf("create rate_limits: %w", err)
	}
	return nil
}

// row is the stored shape of one key.
type row struct {
	Key         string `db:"key"`
	WindowStart int64  `db:"windowStart"`
	Count       int    `db:"count"`
}

// Persist loads the windows stored under bucket and writes later changes back. Call it once, before the limiter serves.
func (l *Limiter) Persist(app core.App, bucket string) error {
	var rows []row
	if err := app.DB().NewQuery("SELECT key, windowStart, count FROM rate_limits WHERE bucket = {:b}").
		Bind(dbx.Params{"b": bucket}).All(&rows); err != nil {
		return fmt.Errorf("load rate limits %s: %w", bucket, err)
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	for _, r := range rows {
		start := time.UnixMilli(r.WindowStart)
		if now.Sub(start) >= l.window || r.Count <= 0 {
			continue
		}
		if l.fixed {
			l.buckets[r.Key] = &fixedWindow{count: min(r.Count, l.limit), resetAt: start.Add(l.window)}
			continue
		}
		events := make([]time.Time, min(r.Count, l.limit))
		for i := range events {
			events[i] = start
		}
		l.hits[r.Key] = events
	}
	l.app, l.bucket, l.lastFlush = app, bucket, now
	return nil
}

// markDirty schedules a write when one is due. The caller holds l.mu.
func (l *Limiter) markDirty(now time.Time) {
	if l.app == nil {
		return
	}
	l.dirty = true
	if l.flushing || now.Sub(l.lastFlush) < flushEvery {
		return
	}
	l.flushing, l.lastFlush = true, now
	go func() {
		if err := l.Flush(); err != nil {
			log.Printf("[ratelimit] %v", err)
		}
		l.mu.Lock()
		l.flushing = false
		l.mu.Unlock()
	}()
}

// rows returns the live windows and drops the ended ones. The caller holds l.mu.
func (l *Limiter) rows(now time.Time) []row {
	if l.fixed {
		rows := make([]row, 0, len(l.buckets))
		for key, b := range l.buckets {
			if !now.Before(b.resetAt) {
				delete(l.buckets, key)
				continue
			}
			rows = append(rows, row{Key: key, WindowStart: b.resetAt.Add(-l.window).UnixMilli(), Count: b.count})
		}
		return rows
	}
	rows := make([]row, 0, len(l.hits))
	for key, events := range l.hits {
		recent := l.prune(events, now)
		l.hits[key] = recent
		if len(recent) > 0 {
			rows = append(rows, row{Key: key, WindowStart: recent[0].UnixMilli(), Count: len(recent)})
		}
	}
	return rows
}

// Flush writes the current windows if anything changed since the last write. It is a no-op without Persist.
func (l *Limiter) Flush() error {
	l.mu.Lock()
	if l.app == nil || !l.dirty {
		l.mu.Unlock()
		return nil
	}
	rows := l.rows(l.now())
	l.dirty = false
	app, bucket := l.app, l.bucket
	l.mu.Unlock()

	l.writeMu.Lock()
	defer l.writeMu.Unlock()
	err := app.RunInTransaction(func(tx core.App) error {
		if _, err := tx.DB().NewQuery("DELETE FROM rate_limits WHERE bucket = {:b}").Bind(dbx.Params{"b": bucket}).Execute(); err != nil {
			return err
		}
		for _, r := range rows {
			if _, err := tx.DB().NewQuery("INSERT INTO rate_limits (bucket, key, windowStart, count) VALUES ({:b}, {:k}, {:s}, {:c})").
				Bind(dbx.Params{"b": bucket, "k": r.Key, "s": r.WindowStart, "c": r.Count}).Execute(); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		l.mu.Lock()
		l.dirty = true
		l.mu.Unlock()
		return fmt.Errorf("save rate limits %s: %w", bucket, err)
	}
	return nil
}

// Flusher is anything that writes its pending state on shutdown: the rate limiters, and an app's own limits that
// share the table (Drift's WebDAV limits).
type Flusher interface{ Flush() error }

var (
	registryMu sync.Mutex
	registry   = map[core.App][]Flusher{}
)

// Register adds f to what FlushAll writes for app.
func Register(app core.App, f Flusher) {
	registryMu.Lock()
	registry[app] = append(registry[app], f)
	registryMu.Unlock()
}

// Persistent loads l's windows from bucket, registers it for FlushAll and returns it: a limiter whose windows survive
// restarts. Drift and Harbour: ratelimit.Persistent(app, "auth", ratelimit.New(5, time.Minute)).
func Persistent(app core.App, bucket string, l *Limiter) (*Limiter, error) {
	if err := l.Persist(app, bucket); err != nil {
		return nil, err
	}
	Register(app, l)
	return l, nil
}

// FlushAll writes the pending windows of every limiter registered for app and forgets them; the terminate hook calls it.
func FlushAll(app core.App) {
	registryMu.Lock()
	ls := registry[app]
	delete(registry, app)
	registryMu.Unlock()
	for _, l := range ls {
		if err := l.Flush(); err != nil {
			log.Printf("[ratelimit] %v", err)
		}
	}
}
