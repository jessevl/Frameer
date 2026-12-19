// @file flow.go
// @description POST /api/setup/claim, the one flow of every app: the token, the claim's state, the body, a fresh link
// and the owner (or a refreshed link) in one transaction, and the answer {url, expiresAt}. What the app owns is a hook:
// whether it is ready, whether the claim is spent, reading the body with its texts, and making the owner.
// Used by: Drift's internal/setup, Harbour's internal/household and Lighthouse's and Reel's claim (single.go).
//
// A claim stays open until the owner has set a password through a link. While open, a repeated call with the same
// household and admin answers with a fresh link and the earlier one stops working (the app's Open); a different body
// is 409; once spent every call is 409.
package claim

import (
	"net/http"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// Flow is one app's POST /api/setup/claim.
type Flow struct {
	// Guard checks the token; nil (no token set) answers 404 with NotFoundText, as if the route did not exist.
	Guard *Guard
	// NotFoundText is the 404's text: Lighthouse and Reel "Not found.", Drift and Harbour "" (PocketBase's default).
	NotFoundText string
	// ReadyFirst answers 503 before the token is compared (Lighthouse, Reel: 404, 429, 503, 401, 409, 400). Without it
	// the order is Drift's and Harbour's: 404, 429, 401, 409, 503, 400.
	ReadyFirst bool
	// Ready returns the 503 while the app's schema is not there yet, else nil.
	Ready func(app core.App) error
	// Spent reports whether the claim is over. It is asked before the body is read and again inside the transaction;
	// an error that is not an API error answers 500.
	Spent func(app core.App) (bool, error)
	// SpentError is the 409 for a spent claim, with the app's text.
	SpentError func() error
	// Read reads and checks the body with the app's texts and returns it with the cleaned public address.
	Read func(e *core.RequestEvent) (in Input, publicURL string, err error)
	// PasswordBytes is the size of the random password the owner gets, which nobody knows (the link replaces it):
	// Drift and Harbour 24, Lighthouse and Reel 32.
	PasswordBytes int
	// Open runs inside the transaction once the claim is known not spent: it makes the owner and records the link's
	// hash (HashSecret(secret)) with its expiry, or, for an open claim, checks the body against the first one (a 409
	// for other details) and replaces the earlier links.
	Open func(tx core.App, in Input, password, secret string, now, expires time.Time) error
	// After runs once the transaction is saved (Harbour: tell open screens the household changed). Optional.
	After func(app core.App)
	// NoStore sends Cache-Control: no-store with the link (Lighthouse, Reel).
	NoStore bool
}

// Claim is the handler of POST /api/setup/claim.
func (f *Flow) Claim(e *core.RequestEvent) error {
	if f.Guard == nil {
		return e.NotFoundError(f.NotFoundText, nil)
	}
	if f.ReadyFirst {
		if err := f.Guard.Blocked(e); err != nil {
			return err
		}
		if err := f.Ready(e.App); err != nil {
			return err
		}
		if err := f.Guard.Match(e); err != nil {
			return err
		}
	} else if err := f.Guard.Check(e); err != nil {
		return err
	}
	if sp, err := f.Spent(e.App); err != nil {
		return asAPIError(e, err)
	} else if sp {
		return f.SpentError()
	}
	if !f.ReadyFirst {
		if err := f.Ready(e.App); err != nil {
			return err
		}
	}
	in, base, err := f.Read(e)
	if err != nil {
		return err
	}
	secret, err := RandomSecret(32)
	if err != nil {
		return e.InternalServerError("", err)
	}
	password, err := RandomSecret(f.PasswordBytes)
	if err != nil {
		return e.InternalServerError("", err)
	}
	now := time.Now()
	expires := now.Add(Lifetime)
	err = e.App.RunInTransaction(func(tx core.App) error {
		if sp, err := f.Spent(tx); err != nil {
			return err
		} else if sp {
			return f.SpentError()
		}
		return f.Open(tx, in, password, secret, now, expires)
	})
	if err != nil {
		return asAPIError(e, err)
	}
	if f.After != nil {
		f.After(e.App)
	}
	if f.NoStore {
		e.Response.Header().Set("Cache-Control", "no-store")
	}
	return e.JSON(http.StatusOK, map[string]string{
		"url":       LinkURL(base, secret),
		"expiresAt": expires.UTC().Format(time.RFC3339),
	})
}
