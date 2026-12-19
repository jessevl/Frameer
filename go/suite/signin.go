// @file signin.go
// @description POST /api/suite/signin: verifies Yard's id token, upserts the person from it (a missed push heals), refuses a disabled account with 403, and answers with the app's normal session response (the one password sign-in returns), so "keep me signed in" and the session records work as ever. RegisterHooks closes password sign-in when managed and refuses a disabled account.
// Used by: each app's internal/suite (the route, with the app's people) and internal/server (hooks). Contract: each app's docs/api/suite-accounts.md.
package suite

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/hook"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/suitetoken"
)

// FindBySub looks up the app's account linked to Yard's person id; nil and no error when there is none.
type FindBySub func(app core.App, sub string) (*core.Record, error)

// UpsertFromToken creates or updates the person the token names and returns their users record. An error that is a
// *router.ApiError is answered as it is; any other is a 500.
type UpsertFromToken func(app core.App, c *Claims) (*core.Record, error)

// SignIn returns the POST /api/suite/signin handler. find and upsert are the app's people; standalone the handler
// answers 404. Safe on nil.
func (m *Managed) SignIn(find FindBySub, upsert UpsertFromToken) func(e *core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if !m.On() {
			return e.NotFoundError("", nil)
		}
		var body struct {
			IDToken string `json:"idToken"`
			Nonce   string `json:"nonce"`
		}
		// The body is read once and put back: PocketBase's session response reads the request again (fields, expand).
		raw, err := io.ReadAll(http.MaxBytesReader(e.Response, e.Request.Body, 16<<10))
		e.Request.Body = io.NopCloser(bytes.NewReader(raw))
		if err != nil || json.Unmarshal(raw, &body) != nil || body.IDToken == "" {
			return router.NewBadRequestError("Send {idToken, nonce} as JSON.", nil)
		}
		c, err := m.v.Verify(body.IDToken, body.Nonce)
		if err != nil {
			// The reason ("expired", "wrong iss") never holds a claim's value; the caller gets one generic answer.
			e.App.Logger().Debug("suite sign-in refused", "reason", err.Error())
		}
		switch {
		case errors.Is(err, suitetoken.ErrMalformed):
			return router.NewBadRequestError("The sign-in token is malformed.", nil)
		case err != nil:
			return router.NewUnauthorizedError("This sign-in link is not valid. Try again.", nil)
		}
		if existing, err := find(e.App, c.Sub); err != nil {
			return e.InternalServerError("", err)
		} else if existing != nil && existing.GetBool("disabled") {
			return e.ForbiddenError(m.noAccess(), nil)
		}
		user, err := upsert(e.App, &c)
		if err != nil {
			var apiErr *router.ApiError
			if errors.As(err, &apiErr) {
				return apiErr
			}
			return e.InternalServerError("", err)
		}
		return apis.RecordAuthResponse(e, user, "yard", nil)
	}
}

func (m *Managed) noAccess() string {
	return "You don't have access to " + m.opts.Name + ". Ask your Yard admin."
}

// RegisterHooks closes password sign-in to everyone, the owner included, when managed ("Sign in with Yard."),
// and refuses a disabled account anywhere a session is made. It is a no-op standalone.
func (m *Managed) RegisterHooks(app core.App) {
	if !m.On() {
		return
	}
	// The home IPv6 prefixes Yard pushed, into memory for netaddr.IsPrivate.
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		ApplyHomeNets(se.App)
		return se.Next()
	})
	app.OnRecordAuthWithPasswordRequest("users").BindFunc(func(e *core.RecordAuthWithPasswordRequestEvent) error {
		return e.ForbiddenError("Sign in with Yard.", nil)
	})
	if m.opts.RefuseDisabledOnEveryAuth {
		// Every session is made through OnRecordAuthRequest (password, Yard, refresh); a disabled account gets none.
		// It runs before a session service's hook (priority -100), so a refused account gets no session record.
		app.OnRecordAuthRequest("users").Bind(&hook.Handler[*core.RecordAuthRequestEvent]{
			Id:       m.opts.ClientID + "SuiteDisabled",
			Priority: -100,
			Func: func(e *core.RecordAuthRequestEvent) error {
				if e.Record != nil && e.Record.GetBool("disabled") {
					return e.ForbiddenError(m.noAccess(), nil)
				}
				return e.Next()
			},
		})
		return
	}
	app.OnRecordAuthRefreshRequest("users").BindFunc(func(e *core.RecordAuthRefreshRequestEvent) error {
		if e.Record != nil && e.Record.GetBool("disabled") {
			return e.ForbiddenError(m.noAccess(), nil)
		}
		return e.Next()
	})
}
