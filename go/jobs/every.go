// @file every.go
// @description Scheduled work: run a function on a cron expression, with logging and panic recovery.
// Used by: the apps' nightly and periodic tasks (Drift's trash purge and blob collection, job pruning in Drift and Harbour).
package jobs

import (
	"log"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// Every runs fn on the cron expression (PocketBase's scheduler, server time) once the server is serving.
// Errors and panics are logged, never fatal; the next tick runs as usual. Names must be unique per app.
func Every(app core.App, name, cron string, fn func() error) {
	app.Cron().MustAdd(name, cron, func() {
		if err := safely(fn); err != nil {
			log.Printf("[jobs] scheduled task %s failed: %v", name, err)
		}
	})
}
