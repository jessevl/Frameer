// @file claim.go
// @description Yard's setup claim (the contract is Yard's docs/api/suite.md), the parts every app shares: the setup
// token header and its constant-time check, the claim body, the link's secret and its hash, the one-time use of a
// link, the dead-link answer and the per-client link budget.
// Used by: the claim flow (flow.go), the token guard (guard.go), Lighthouse's and Reel's claim (single.go), and the
// apps' own claim link routes (Drift's setup, Harbour's household).
//
// With the app's <PREFIX>_SETUP_TOKEN set, POST /api/setup/claim creates the first user (the owner) without a usable
// password and answers with a one-hour, single-use link; GET /api/claim/{secret} and POST /api/claim/{secret}/accept
// let the person open it and choose a password. Neither the token, the link's secret nor a password is ever logged
// (go/logmask masks the link's path).
package claim

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/ratelimit"
)

// Contract constants.
const (
	// TokenHeader carries the setup token.
	TokenHeader = "X-Setup-Token"
	// Lifetime is how long a claim link works.
	Lifetime = time.Hour
	// MaxBody is the most a claim body may be.
	MaxBody = 4 << 10
	// WrongTokensMax wrong setup tokens block for WrongTokenBlock.
	WrongTokensMax  = 5
	WrongTokenBlock = time.Minute
	// LinkBudget is how many claim link requests one client may make a minute (Lighthouse, Reel).
	LinkBudget = 30
)

// Input is the body of POST /api/setup/claim. Unknown fields are ignored.
type Input struct {
	Household struct {
		Name     string `json:"name"`
		TimeZone string `json:"timeZone"`
	} `json:"household"`
	Admin struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	} `json:"admin"`
	PublicURL string `json:"publicUrl"`
}

// TokenMatches compares in constant time: both sides are hashed first, so lengths never show in the timing.
func TokenMatches(given, expected string) bool {
	a, b := sha256.Sum256([]byte(given)), sha256.Sum256([]byte(expected))
	return subtle.ConstantTimeCompare(a[:], b[:]) == 1
}

// HashSecret is how a link's secret is stored: its SHA-256, hex. The secret has 256 random bits, so a fast hash is enough.
func HashSecret(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

// RandomSecret is n random bytes, base64url without padding: a link's secret (32) or the password nobody knows.
func RandomSecret(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("random secret: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// LinkURL is the claim link the answer carries.
func LinkURL(base, secret string) string { return base + "/claim/" + secret }

// ErrDead is the answer for a link that is unknown, used or expired: one 404 for all three.
var ErrDead = router.NewNotFoundError("This link is not valid any more.", nil)

// Spend runs the app's conditional UPDATE that marks a link used (its WHERE requires the link unused, so two requests
// with one link cannot both win) and returns ErrDead when it changed no row. A database error is returned as it is.
func Spend(tx core.App, query string, params dbx.Params) error {
	res, err := tx.DB().NewQuery(query).Bind(params).Execute()
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return ErrDead
	}
	return nil
}

// TableReady reports whether the app's claim table exists (it may be empty): the claim answers 503 until it does.
func TableReady(app core.App, table string) bool {
	var one int
	err := app.DB().NewQuery("SELECT 1 FROM " + table + " LIMIT 1").Row(&one)
	return err == nil || errors.Is(err, sql.ErrNoRows)
}

// LinkLimit keeps guessing of link secrets slow (Lighthouse, Reel): LinkBudget requests a minute per client, then a
// 429 with Retry-After. Bind it to the two link routes.
func LinkLimit(l *ratelimit.Limiter) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if ok, _, wait := l.Check("claim:" + e.RealIP()); !ok {
			return ratelimit.TooMany(e, wait, "Too many requests. Please try again later.")
		}
		return e.Next()
	}
}

// asAPIError keeps an API error and turns anything else into a 500 that does not show it.
func asAPIError(e *core.RequestEvent, err error) error {
	var apiErr *router.ApiError
	if errors.As(err, &apiErr) {
		return apiErr
	}
	return e.InternalServerError("", err)
}
