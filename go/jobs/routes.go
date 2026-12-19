// @file routes.go
// @description GET /api/jobs/{id}: the state and progress of a job, for whoever the app's Allow lets see it.
// Used by: each app's internal/jobs (Drift: workspace members, for the job types a client follows; Harbour: the owner
// and admins).
//
// The jobs collection is locked to clients, so this endpoint is how they follow a job. A job the caller may not see is
// a 404, so its existence is not revealed.
package jobs

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"
)

// Row is the stored job a status request found, as Allow sees it.
type Row struct {
	ID    string
	Type  string
	State string
	Scope string // the Config.Scope column, may be empty
}

// Allow decides whether the caller may follow the job: nil lets them, NotFound() hides the job, any other error is
// returned as it is (a 401 or 403 of the app's own).
type Allow func(e *core.RequestEvent, job Row) error

// NotFound is the answer for a job that does not exist or that the caller may not see.
func NotFound() error { return router.NewNotFoundError("Job not found", nil) }

// Status is the public view of a job.
type Status struct {
	ID    string `json:"id"`
	Type  string `json:"type"`
	State string `json:"state"`
	Error string `json:"error"`
	Done  int    `json:"done"`
	Total int    `json:"total"`
	// Result is whatever the handler stored under "result" in the payload.
	Result json.RawMessage `json:"result,omitempty"`
}

// RegisterRoutes binds the job status endpoint and returns the route, so the app can bind its middleware (Drift:
// apis.RequireAuth("users"); Harbour: its sign-in check, before the job is looked up).
func (c Config) RegisterRoutes(r *router.Router[*core.RequestEvent], allow Allow) *router.Route[*core.RequestEvent] {
	return r.GET("/api/jobs/{id}", func(e *core.RequestEvent) error { return c.status(e, allow) })
}

func (c Config) status(e *core.RequestEvent, allow Allow) error {
	var row struct {
		ID      string `db:"id"`
		Scope   string `db:"scope"`
		Type    string `db:"type"`
		State   string `db:"state"`
		Error   string `db:"error"`
		Payload string `db:"payload"`
	}
	err := e.App.DB().NewQuery("SELECT id, COALESCE(" + c.scope() + ", '') AS scope, type, state, COALESCE(error, '') AS error, COALESCE(payload, '') AS payload FROM jobs WHERE id = {:id}").
		Bind(dbx.Params{"id": e.Request.PathValue("id")}).One(&row)
	if errors.Is(err, sql.ErrNoRows) {
		return NotFound()
	}
	if err != nil {
		return e.InternalServerError("", err)
	}
	if err := allow(e, Row{ID: row.ID, Type: row.Type, State: row.State, Scope: row.Scope}); err != nil {
		return err
	}

	st := Status{ID: row.ID, Type: row.Type, State: row.State, Error: row.Error}
	var payload struct {
		Total  int             `json:"total"`
		Result json.RawMessage `json:"result"`
	}
	_ = json.Unmarshal([]byte(row.Payload), &payload) // an unreadable payload only means no result
	st.Total, st.Result = payload.Total, payload.Result
	if m := Get(e.App); m != nil {
		if p, ok := m.ProgressOf(row.ID); ok {
			st.Done, st.Total = p.Done, p.Total
		}
	}
	if row.State == "done" && st.Total > 0 {
		st.Done = st.Total
	}
	return e.JSON(http.StatusOK, st)
}
