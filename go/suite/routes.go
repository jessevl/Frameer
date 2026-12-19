// @file routes.go
// @description The suite account routes: GET /api/suite/info (public) and POST /api/suite/signin (public; the app rate limits it with password sign-in), and Yard's push routes (push key; Yard's proxy refuses them on public names) GET /api/suite/roles, GET /api/suite/people, PUT and DELETE /api/suite/people/{sub}, GET, PUT and DELETE /api/suite/dbadmin (the database admin), GET and PUT /api/suite/config (the gate's public names), guarded by `Authorization: Suite <push key>`. Standalone, all but info answer 404. The push routes unbind PocketBase's reject-unknown-token check (it answers 401 to any Authorization it cannot load) on these routes only.
// Used by: each app's internal/suite (RegisterAccountRoutes, with its People, roles and database admin). Contract: each app's docs/api/suite-accounts.md.
package suite

import (
	"encoding/json"
	"errors"
	"maps"
	"net/http"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/accounts"
)

// AccountRoutes is what an app's account routes need besides its managed state. People, Roles and DBAdminEmail are
// required.
type AccountRoutes struct {
	// People applies the pushes and the sign-in.
	People *People
	// Roles are the descriptions Yard shows in its access matrix (80 characters at most each), by role.
	Roles map[string]string
	// DBAdminEmail is the e-mail of the app's database admin ("dbadmin@drift.yard.local").
	DBAdminEmail string
	// Info are extra fields GET /api/suite/info answers when managed (Drift: "restore", its restore contract version).
	Info map[string]any
}

// RegisterAccountRoutes binds the account routes. m is nil when standalone: info says so, the rest answer 404.
func RegisterAccountRoutes(r *router.Router[*core.RequestEvent], m *Managed, o AccountRoutes) {
	r.GET("/api/suite/info", func(e *core.RequestEvent) error {
		if !m.On() {
			return e.JSON(http.StatusOK, map[string]any{"managed": false})
		}
		out := maps.Clone(o.Info)
		if out == nil {
			out = map[string]any{}
		}
		out["managed"], out["yardUrl"], out["clientId"], out["public"] = true, m.YardURL(), m.opts.ClientID, false
		if g := LoadGate(e.App); g.SigninURL != "" && g.IsPublicHost(e.Request) {
			out["yardUrl"], out["public"] = g.SigninURL, true
		}
		return e.JSON(http.StatusOK, out)
	})
	r.POST("/api/suite/signin", m.SignIn(FindPerson, func(app core.App, c *Claims) (*core.Record, error) {
		_, user, err := o.People.Upsert(app, c.Sub, Input{Name: c.Name, Email: c.Email, Role: c.Role})
		return user, err
	}))
	push := func(method, path string, h func(e *core.RequestEvent) error) { m.PushRoute(r, method, path, h) }
	push(http.MethodGet, "/api/suite/roles", func(e *core.RequestEvent) error {
		return e.JSON(http.StatusOK, map[string]any{"roles": o.Roles})
	})
	// The gate's public names and sign-in address; an empty list and address clear it.
	push(http.MethodGet, "/api/suite/config", HandleConfigGet)
	push(http.MethodPut, "/api/suite/config", HandleConfigPut)
	push(http.MethodGet, "/api/suite/people", func(e *core.RequestEvent) error {
		people, err := o.People.List(e.App)
		if err != nil {
			return e.InternalServerError("", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"people": people})
	})
	push(http.MethodPut, "/api/suite/people/{sub}", func(e *core.RequestEvent) error {
		var in Input
		e.Request.Body = http.MaxBytesReader(e.Response, e.Request.Body, 8<<10)
		if err := json.NewDecoder(e.Request.Body).Decode(&in); err != nil {
			return badRequest("Send {name, email, role, enabled} as JSON.")
		}
		p, _, err := o.People.Upsert(e.App, e.Request.PathValue("sub"), in)
		if err != nil {
			return asAPIError(e, err)
		}
		return e.JSON(http.StatusOK, p)
	})
	// The database admin: the PocketBase superuser, a separate account that exists only while Yard has it on.
	push(http.MethodGet, "/api/suite/dbadmin", func(e *core.RequestEvent) error {
		return e.JSON(http.StatusOK, map[string]any{"enabled": accounts.DBAdminEnabled(e.App, o.DBAdminEmail), "email": o.DBAdminEmail})
	})
	push(http.MethodPut, "/api/suite/dbadmin", func(e *core.RequestEvent) error {
		var in struct {
			Password string `json:"password"`
		}
		e.Request.Body = http.MaxBytesReader(e.Response, e.Request.Body, 4<<10)
		if err := json.NewDecoder(e.Request.Body).Decode(&in); err != nil {
			return badRequest("Send {password} as JSON.")
		}
		email, err := accounts.SetDBAdmin(e.App, o.DBAdminEmail, in.Password)
		if errors.Is(err, accounts.ErrDBAdminPassword) {
			return badRequest(err.Error())
		} else if err != nil {
			return e.InternalServerError("", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"email": email})
	})
	push(http.MethodDelete, "/api/suite/dbadmin", func(e *core.RequestEvent) error {
		if err := accounts.RemoveDBAdmin(e.App, o.DBAdminEmail); err != nil {
			return e.InternalServerError("", err)
		}
		return e.NoContent(http.StatusNoContent)
	})
	push(http.MethodDelete, "/api/suite/people/{sub}", func(e *core.RequestEvent) error {
		keep := true
		switch e.Request.URL.Query().Get("data") {
		case "", "keep":
		case "delete":
			keep = false
		default:
			return badRequest("data must be keep or delete.")
		}
		if err := o.People.Remove(e.Request.Context(), e.App, e.Request.PathValue("sub"), keep); err != nil {
			return asAPIError(e, err)
		}
		return e.NoContent(http.StatusNoContent)
	})
}

func asAPIError(e *core.RequestEvent, err error) error {
	var apiErr *router.ApiError
	if errors.As(err, &apiErr) {
		return apiErr
	}
	return e.InternalServerError("", err)
}
