// @file routes.go
// @description The /v1/settings routes: nested reads of the system and the user's own scope, bulk and single writes (system keys need an admin).
// Used by: each app's internal/server (registers them on its /v1 group, through its internal/settings).
//
// Reads mask secrets; writes of system keys need an admin. A key written as "user.<key>" goes to the signed-in
// person's own scope (player languages and the like).
package settings

import (
	"encoding/json"
	"net/http"
	"strings"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"
	"github.com/jessevl/frameer/go/apierr"
)

// Routes holds what the handlers need. Only Svc is required.
type Routes struct {
	Svc *Service
	// IsAdmin says who may write system keys (Lighthouse: the owner or an admin). Nil: users.admin (Reel).
	IsAdmin func(user *core.Record) bool
	// MemberVisible says which system keys someone who is not an admin reads (Lighthouse: the module switches). Nil:
	// every key, secrets masked (Reel).
	MemberVisible func(key string) bool
}

const maxBody = 1 << 20

// Register adds the routes to the /v1 group. The group's middleware has signed the user in.
func (r *Routes) Register(g *router.RouterGroup[*core.RequestEvent]) {
	g.GET("/settings", r.getAll)
	g.PUT("/settings", r.putAll)
	g.GET("/settings/{key}", r.getOne)
	g.PUT("/settings/{key}", r.putOne)
}

func (r *Routes) isAdmin(e *core.RequestEvent) bool {
	if r.IsAdmin != nil {
		return r.IsAdmin(e.Auth)
	}
	return e.Auth.GetBool("admin")
}

// systemFor is what the person may read of the system scope: an admin everything (secrets masked), anyone else what
// MemberVisible lets through.
func (r *Routes) systemFor(e *core.RequestEvent) map[string]any {
	if r.MemberVisible == nil || r.isAdmin(e) {
		return r.Svc.Nested(SystemScope)
	}
	return r.Svc.NestedWhere(SystemScope, r.MemberVisible)
}

func (r *Routes) everything(e *core.RequestEvent) error {
	out := r.systemFor(e)
	out["user"] = r.Svc.Nested(UserScope(e.Auth.Id))
	return e.JSON(http.StatusOK, out)
}

func (r *Routes) getAll(e *core.RequestEvent) error { return r.everything(e) }

// readObject decodes the body as a JSON object. When it is not one, it has already answered 400 and ok is false;
// the handler returns err (nil once the answer is written) and writes nothing more.
func readObject(e *core.RequestEvent) (body map[string]any, ok bool, err error) {
	dec := json.NewDecoder(http.MaxBytesReader(e.Response, e.Request.Body, maxBody))
	if derr := dec.Decode(&body); derr != nil || body == nil {
		return nil, false, apierr.BadRequest(e, "Request body must be a JSON object")
	}
	return body, true, nil
}

func invalid(e *core.RequestEvent, err error) error {
	return apierr.BadRequest(e, strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": "))
}

func (r *Routes) putAll(e *core.RequestEvent) error {
	body, ok, err := readObject(e)
	if !ok {
		return err
	}
	system := map[string]any{}
	user := map[string]any{}
	for key, v := range body {
		if rest, ok := strings.CutPrefix(key, "user."); ok {
			user[rest] = v
			continue
		}
		if !r.isAdmin(e) {
			return apierr.Forbidden(e, "Admin access required for system settings")
		}
		system[key] = v
	}
	if len(system) > 0 {
		if err := r.Svc.Update(system, SystemScope); err != nil {
			return r.storeError(e, err)
		}
	}
	if len(user) > 0 {
		if err := r.Svc.Update(user, UserScope(e.Auth.Id)); err != nil {
			return r.storeError(e, err)
		}
	}
	return r.everything(e)
}

func (r *Routes) storeError(e *core.RequestEvent, err error) error {
	if strings.HasPrefix(err.Error(), ErrInvalid.Error()) {
		return invalid(e, err)
	}
	return apierr.Internal(e, err)
}

// lookup walks a nested object by dot-notation parts.
func lookup(nested map[string]any, parts []string) (any, bool) {
	var cur any = nested
	for _, p := range parts {
		m, ok := cur.(map[string]any)
		if !ok {
			return nil, false
		}
		if cur, ok = m[p]; !ok {
			return nil, false
		}
	}
	return cur, true
}

func (r *Routes) getOne(e *core.RequestEvent) error {
	key := e.Request.PathValue("key")
	parts := strings.Split(key, ".")
	// The user's own scope first, then the system's.
	v, ok := lookup(r.Svc.Nested(UserScope(e.Auth.Id)), parts)
	if !ok {
		v, ok = lookup(r.systemFor(e), parts)
	}
	if !ok {
		return apierr.NotFound(e, "Setting not found: "+key)
	}
	return e.JSON(http.StatusOK, map[string]any{"key": key, "value": v})
}

func (r *Routes) putOne(e *core.RequestEvent) error {
	key := e.Request.PathValue("key")
	var body map[string]json.RawMessage
	if err := json.NewDecoder(http.MaxBytesReader(e.Response, e.Request.Body, maxBody)).Decode(&body); err != nil || body == nil {
		return apierr.BadRequest(e, `Request body must have a "value" field`)
	}
	rawValue, ok := body["value"]
	if !ok {
		return apierr.BadRequest(e, `Request body must have a "value" field`)
	}
	var value any
	if err := json.Unmarshal(rawValue, &value); err != nil {
		return apierr.BadRequest(e, "Invalid value")
	}
	scope, name := SystemScope, key
	if rest, isUser := strings.CutPrefix(key, "user."); isUser {
		scope, name = UserScope(e.Auth.Id), rest
	} else if !r.isAdmin(e) {
		return apierr.Forbidden(e, "Admin access required for system settings")
	}
	if err := r.Svc.Update(map[string]any{name: value}, scope); err != nil {
		return r.storeError(e, err)
	}
	if r.Svc.IsSecret(name) {
		if s, ok := value.(string); ok && s != "" {
			value = Mask
		}
	}
	return e.JSON(http.StatusOK, map[string]any{"key": key, "value": value})
}
