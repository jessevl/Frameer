// @file single.go
// @description Lighthouse's and Reel's claim, whole: the flow on their one-row `setup_claims` table, with the link
// routes. The person's e-mail becomes the owner's e-mail.
// Used by: Lighthouse's and Reel's internal/setup; AfterCreate makes Lighthouse's default folder.
//
// The claim is the row
// with id 1; it is spent once used_at is set, and an install that has users and no claim row can never be claimed.
// Wrong tokens are counted per client (five a minute, the right token blocked too); the link routes allow LinkBudget
// requests a minute per client, and a dead link counts as a failed sign-in in the server's AuthFailures, which also
// blocks both link routes. Errors use PocketBase's {status, message, data} shape.
package claim

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"ganigeorgiev.com/pocketbase/dbx"
	validation "ganigeorgiev.com/pocketbase/ozzo-validation/v4"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/ratelimit"
)

// SingleOptions are the app's parts of the claim.
type SingleOptions struct {
	// Token is <PREFIX>_SETUP_TOKEN; empty leaves the claim off (404).
	Token string
	// Managed: under Yard nobody has a password, so the link opens the app and sets none.
	Managed bool
	// Failures is the server's failed sign-in budget, which dead links count against.
	Failures *ratelimit.AuthFailures
	// AfterCreate runs in the claim's transaction once the owner is saved (Lighthouse: its default folder). Optional.
	AfterCreate func(tx core.App, userID string) error
	// ValidPassword and SetPassword are the app's password rules (8 characters to 72 bytes) and how it stores one.
	ValidPassword func(password string) bool
	SetPassword   func(user *core.Record, password string)
}

// Single is the claim of an app with the one-row setup_claims table.
type Single struct {
	o     SingleOptions
	flow  *Flow
	links *ratelimit.Limiter
}

var emailPattern = regexp.MustCompile(`^[^\s@:]+@[^\s@:]+\.[^\s@:]+$`)

// NewSingle returns the claim.
func NewSingle(o SingleOptions) *Single {
	s := &Single{o: o, links: ratelimit.NewFixed(LinkBudget, time.Minute)}
	s.flow = &Flow{
		Guard:        NewGuard(o.Token, GuardOptions{WrongText: WrongTokenTextShort, PerClient: true}),
		NotFoundText: "Not found.",
		ReadyFirst:   true,
		Ready: func(app core.App) error {
			if !TableReady(app, "setup_claims") {
				return router.NewApiError(http.StatusServiceUnavailable, "Not ready yet.", nil)
			}
			return nil
		},
		Spent:         singleSpent,
		SpentError:    errSingleSpent,
		Read:          readSingle,
		PasswordBytes: 32,
		Open:          s.open,
		NoStore:       true,
	}
	return s
}

// RegisterRoutes binds the claim routes. Without a token POST /api/setup/claim answers 404, as if it did not exist.
func (s *Single) RegisterRoutes(r *router.Router[*core.RequestEvent]) {
	r.POST("/api/setup/claim", s.flow.Claim)
	r.GET("/api/claim/{secret}", s.show).BindFunc(LinkLimit(s.links))
	r.POST("/api/claim/{secret}/accept", s.accept).BindFunc(LinkLimit(s.links))
}

// singleSpent: the admin set a password through a link, or the app has users and no claim was ever made.
func singleSpent(app core.App) (bool, error) {
	var used sql.NullInt64
	err := app.DB().NewQuery(`SELECT used_at FROM setup_claims WHERE id = 1`).Row(&used)
	if err == nil {
		return used.Valid, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	var one int
	err = app.DB().NewQuery(`SELECT 1 FROM users LIMIT 1`).Row(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func errSingleSpent() error { return router.NewApiError(http.StatusConflict, "Already set up.", nil) }

func fieldError(field, msg string) error {
	return router.NewBadRequestError("Invalid request.", validation.Errors{field: validation.NewError("validation_invalid", msg)})
}

func trimmed(v, field string, max int) (string, error) {
	t := strings.TrimSpace(v)
	if t == "" {
		return "", fieldError(field, "Required.")
	}
	if utf8.RuneCountInString(t) > max {
		return "", fieldError(field, fmt.Sprintf("At most %d characters.", max))
	}
	return t, nil
}

// readSingle reads the body (at most MaxBody) and checks it. Unknown fields are ignored.
func readSingle(e *core.RequestEvent) (Input, string, error) {
	var in Input
	raw, err := io.ReadAll(io.LimitReader(e.Request.Body, MaxBody+1))
	if err != nil || len(raw) > MaxBody {
		return in, "", e.BadRequestError("The body is larger than 4 KiB.", nil)
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, "", e.BadRequestError("The body is not valid JSON.", nil)
	}
	if err := validateSingle(&in); err != nil {
		return in, "", err
	}
	return in, in.PublicURL, nil
}

// validateSingle checks the body and cleans it in place.
func validateSingle(in *Input) error {
	var err error
	if in.Household.TimeZone, err = trimmed(in.Household.TimeZone, "household.timeZone", 64); err != nil {
		return err
	}
	if _, lerr := time.LoadLocation(in.Household.TimeZone); lerr != nil || in.Household.TimeZone == "Local" {
		return fieldError("household.timeZone", "Not a time zone name.")
	}
	if in.Admin.Email, err = trimmed(in.Admin.Email, "admin.email", 254); err != nil {
		return err
	}
	in.Admin.Email = strings.ToLower(in.Admin.Email)
	// A colon is not allowed: HTTP Basic cannot carry it.
	if !emailPattern.MatchString(in.Admin.Email) {
		return fieldError("admin.email", "Not a valid address.")
	}
	raw, err := trimmed(in.PublicURL, "publicUrl", 2048)
	if err != nil {
		return err
	}
	u, perr := url.Parse(raw)
	if perr != nil || u.Host == "" {
		return fieldError("publicUrl", "Not a valid address.")
	}
	if (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.Contains(raw, "#") {
		return fieldError("publicUrl", "An http or https address without credentials, query or fragment.")
	}
	in.PublicURL = strings.TrimRight(raw, "/")
	if in.Household.Name, err = trimmed(in.Household.Name, "household.name", 80); err != nil {
		return err
	}
	in.Admin.Name, err = trimmed(in.Admin.Name, "admin.name", 80)
	return err
}

// open refreshes the open claim's link (same details only) or makes the owner and the claim row.
func (s *Single) open(tx core.App, in Input, password, secret string, now, expires time.Time) error {
	var open struct {
		Name  string `db:"person_name"`
		Email string `db:"person_email"`
		House string `db:"household_name"`
		Zone  string `db:"time_zone"`
	}
	err := tx.DB().NewQuery(`SELECT person_name, person_email, household_name, time_zone FROM setup_claims WHERE id = 1`).One(&open)
	switch {
	case err == nil:
		if open.Name != in.Admin.Name || open.Email != in.Admin.Email || open.House != in.Household.Name || open.Zone != in.Household.TimeZone {
			return router.NewApiError(http.StatusConflict, "Already being claimed with other details.", nil)
		}
		// The old link stops working: its hash is replaced.
		_, err = tx.DB().NewQuery(`UPDATE setup_claims SET token_hash = {:h}, expires_at = {:e}, created_at = {:c} WHERE id = 1`).
			Bind(dbx.Params{"h": HashSecret(secret), "e": expires.UnixMilli(), "c": now.UnixMilli()}).Execute()
		return err
	case errors.Is(err, sql.ErrNoRows):
		return s.create(tx, in, password, secret, now, expires)
	default:
		return err
	}
}

// create makes the owner, the app's AfterCreate (Lighthouse's default folder) and the claim row.
func (s *Single) create(tx core.App, in Input, password, secret string, now, expires time.Time) error {
	col, err := tx.FindCollectionByNameOrId("users")
	if err != nil {
		return fmt.Errorf("find users collection: %w", err)
	}
	user := core.NewRecord(col)
	user.SetEmail(in.Admin.Email)
	user.SetPassword(password)
	user.SetVerified(true)
	user.Set("name", in.Admin.Name)
	user.Set("admin", true)
	if err := tx.Save(user); err != nil {
		var verrs validation.Errors
		if errors.As(err, &verrs) {
			return fieldError("admin.email", "That address cannot be used.")
		}
		return fmt.Errorf("create first user: %w", err)
	}
	if s.o.AfterCreate != nil {
		if err := s.o.AfterCreate(tx, user.Id); err != nil {
			return err
		}
	}
	_, err = tx.DB().NewQuery(`INSERT INTO setup_claims
		(id, token_hash, user_id, person_name, person_email, household_name, time_zone, expires_at, created_at)
		VALUES (1, {:h}, {:u}, {:n}, {:e}, {:hn}, {:tz}, {:x}, {:c})`).Bind(dbx.Params{
		"h": HashSecret(secret), "u": user.Id, "n": in.Admin.Name, "e": in.Admin.Email,
		"hn": in.Household.Name, "tz": in.Household.TimeZone, "x": expires.UnixMilli(), "c": now.UnixMilli(),
	}).Execute()
	return err
}

type liveRow struct {
	UserID string `db:"user_id"`
	Name   string `db:"person_name"`
	Email  string `db:"person_email"`
	House  string `db:"household_name"`
	Zone   string `db:"time_zone"`
}

func live(app core.App, secret string) (liveRow, error) {
	var row liveRow
	err := app.DB().NewQuery(`SELECT user_id, person_name, person_email, household_name, time_zone FROM setup_claims
		WHERE token_hash = {:h} AND used_at IS NULL AND expires_at > {:n}`).
		Bind(dbx.Params{"h": HashSecret(secret), "n": time.Now().UnixMilli()}).One(&row)
	if errors.Is(err, sql.ErrNoRows) {
		return row, ErrDead
	}
	return row, err
}

// dead answers a dead link and counts it as a failed sign-in of the client.
func (s *Single) dead(e *core.RequestEvent) error {
	s.o.Failures.Record(e.RealIP())
	return ErrDead
}

func (s *Single) blocked(e *core.RequestEvent) error {
	if wait := s.o.Failures.Wait(e.RealIP()); wait > 0 {
		return ratelimit.TooMany(e, wait, "Too many requests. Please try again later.")
	}
	return nil
}

// show is GET /api/claim/{secret}: who the link is for.
func (s *Single) show(e *core.RequestEvent) error {
	if err := s.blocked(e); err != nil {
		return err
	}
	row, err := live(e.App, e.Request.PathValue("secret"))
	if err != nil {
		if errors.Is(err, ErrDead) {
			return s.dead(e)
		}
		return e.InternalServerError("", err)
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusOK, map[string]any{
		"person":    map[string]string{"name": row.Name, "email": row.Email},
		"household": map[string]string{"name": row.House, "timeZone": row.Zone},
		"managed":   s.o.Managed,
	})
}

// accept is POST /api/claim/{secret}/accept: it sets the password, uses the link up and answers the username (the
// e-mail) and a sign-in token, so the page can go straight in. Under Yard it sets no password: one sent is ignored and
// the owner keeps the random, unusable one from the claim.
func (s *Single) accept(e *core.RequestEvent) error {
	if err := s.blocked(e); err != nil {
		return err
	}
	var body struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(io.LimitReader(e.Request.Body, MaxBody)).Decode(&body); err != nil {
		return e.BadRequestError("The body is not valid JSON.", nil)
	}
	if !s.o.Managed && !s.o.ValidPassword(body.Password) {
		return router.NewBadRequestError("Invalid request.", validation.Errors{
			"password": validation.NewError("validation_length_out_of_range", "8 characters to 72 bytes."),
		})
	}
	secret := e.Request.PathValue("secret")
	var user *core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		row, err := live(tx, secret)
		if err != nil {
			return err
		}
		err = Spend(tx, `UPDATE setup_claims SET used_at = {:t} WHERE token_hash = {:h} AND used_at IS NULL AND expires_at > {:t}`,
			dbx.Params{"t": time.Now().UnixMilli(), "h": HashSecret(secret)})
		if err != nil {
			return err
		}
		if user, err = tx.FindRecordById("users", row.UserID); err != nil {
			return fmt.Errorf("find claim user: %w", err)
		}
		if s.o.Managed {
			return nil
		}
		s.o.SetPassword(user, body.Password)
		return tx.Save(user)
	})
	if err != nil {
		if errors.Is(err, ErrDead) {
			return s.dead(e)
		}
		return asAPIError(e, err)
	}
	token, err := user.NewAuthToken()
	if err != nil {
		return e.InternalServerError("", err)
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusOK, map[string]string{"username": user.Email(), "token": token})
}
