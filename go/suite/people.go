// @file people.go
// @description The people Yard pushes: upsert by `sub` (also used by sign-in, so a missed push heals), list and remove. A person gets the app's normal account, linked by `users.yardSub`; Yard's role maps to the `owner` and `admin` flags; disabling ends sessions and keeps the data; the owner is never demoted or removed. What differs between apps (the household workspace, kids, the clean-up on removal) is a field of People.
// Used by: routes.go (the push routes and sign-in) and each app's internal/suite (its People). Contract: each app's docs/api/suite-accounts.md.
package suite

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"unicode/utf8"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/accounts"
)

var subPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// Person is a Yard person as the contract shows them. Sub is nil for an account that is not linked.
type Person struct {
	Sub     *string `json:"sub"`
	Name    string  `json:"name"`
	Email   string  `json:"email"`
	Role    string  `json:"role"`
	Enabled bool    `json:"enabled"`
}

// Input is the body of PUT /api/suite/people/{sub}, and what a verified token says.
type Input struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Locale  string `json:"locale"`
	Role    string `json:"role"`
	Enabled *bool  `json:"enabled"`
}

// People is how an app keeps the people Yard pushes. Name is required; every other field is optional, and its zero
// value is Drift's and Reel's behaviour.
type People struct {
	// Name is the app's name in the conflict messages ("Drift already has an owner linked to another person.").
	Name string
	// OwnerIsAdmin sets `admin` for the owner as well as for an admin (Harbour, Reel). Off, `admin` is set for role
	// admin only (Drift).
	OwnerIsAdmin bool
	// RefuseOwnerPromotion refuses a linked account that is not the owner when it is pushed with role owner:
	// "<Name> already has an owner." (Harbour). Off, it is refused only while an owner linked to another person exists
	// (Drift, Reel).
	RefuseOwnerPromotion bool
	// ListFilter limits who GET /api/suite/people lists (Harbour: adults only). Nil lists every account.
	ListFilter dbx.Expression
	// CheckAccount may refuse an existing account a push would change, with an error the caller sees (Harbour: "That
	// account is not an adult of the household."). It runs after the owner rules and before the e-mail check.
	CheckAccount func(user *core.Record) error
	// Create makes and saves a new account in the app's own way (Harbour: household.AddPerson, with password as its
	// unusable password). Upsert then disables it when the push says so. Nil: a plain users record (random password,
	// verified, linked, owner when the role is owner) with name, e-mail and flags set as on an update.
	Create func(tx core.App, sub string, in Input, password string) (*core.Record, error)
	// BeforeUpdate runs on an existing account before the push's values are set (Harbour: an initial that followed
	// the old name follows the new one).
	BeforeUpdate func(user *core.Record, in Input)
	// AfterSave runs in the same transaction after the account is saved; an error undoes the push (Drift: the
	// household workspace membership follows the role).
	AfterSave func(tx core.App, user *core.Record, role string) error
	// AccessChanged is told when a push leaves a person enabled or disabled, and before a removal (Reel: the managed
	// state's AccessChanged, which stops signed stream links and TV playback).
	AccessChanged func(userID string, enabled bool)
	// Changed runs after a successful upsert or removal (Harbour: the household's change notice).
	Changed func(app core.App)
	// Delete replaces the default removal, app.Delete (Drift: workspaces.RemoveUser with the handover to the owner;
	// Harbour: its departure clean-up, keep handing calendars and address books to the owner). keep is the DELETE's
	// data=keep (the default) or data=delete. Its error is returned as it is.
	Delete func(ctx context.Context, app core.App, user *core.Record, keep bool) error
}

func badRequest(msg string) error { return router.NewBadRequestError(msg, nil) }

func conflict(msg string) error { return router.NewApiError(http.StatusConflict, msg, nil) }

func (in *Input) validate(sub string) error {
	if !subPattern.MatchString(sub) {
		return badRequest("sub must be 1 to 64 characters of letters, digits, _ or -.")
	}
	in.Name = strings.TrimSpace(in.Name)
	if n := utf8.RuneCountInString(in.Name); n < 1 || n > 80 {
		return badRequest("name must be 1 to 80 characters.")
	}
	in.Email = strings.TrimSpace(in.Email)
	addr, err := mail.ParseAddress(in.Email)
	if err != nil || addr.Address != in.Email || len(in.Email) > 254 {
		return badRequest("email must be a valid address of at most 254 characters.")
	}
	switch in.Role {
	case "owner", "admin", "member":
	default:
		return badRequest("role must be owner, admin or member.")
	}
	return nil
}

func personOf(u *core.Record) Person {
	role := "member"
	switch {
	case u.GetBool("owner"):
		role = "owner"
	case u.GetBool("admin"):
		role = "admin"
	}
	var sub *string
	if s := u.GetString("yardSub"); s != "" {
		sub = &s
	}
	return Person{Sub: sub, Name: u.GetString("name"), Email: u.Email(), Role: role, Enabled: !u.GetBool("disabled")}
}

// List is every account ListFilter lets through, linked ones with their sub.
func (p *People) List(app core.App) ([]Person, error) {
	users, err := app.FindAllRecords("users", p.ListFilter)
	if err != nil {
		return nil, fmt.Errorf("list users: %w", err)
	}
	out := make([]Person, 0, len(users))
	for _, u := range users {
		out = append(out, personOf(u))
	}
	return out, nil
}

func conflictEmail() error {
	return router.NewApiError(http.StatusConflict, "That e-mail address belongs to another account.", map[string]any{
		"email": map[string]string{"code": "validation_not_unique", "message": "Another account already uses this e-mail address."},
	})
}

// saveError turns a unique-e-mail failure into the contract's 409, leaves any other *router.ApiError as it is, and
// wraps the rest.
func saveError(sub string, err error) error {
	var apiErr *router.ApiError
	if errors.As(err, &apiErr) {
		if apiErr.Status == http.StatusBadRequest && strings.Contains(strings.ToLower(apiErr.Error()), "email") {
			return conflictEmail()
		}
		return apiErr
	}
	if strings.Contains(strings.ToLower(err.Error()), "email") {
		return conflictEmail()
	}
	return fmt.Errorf("save person %s: %w", sub, err)
}

// FindPerson is the account linked to Yard's person id, or nil and no error when there is none.
func FindPerson(app core.App, sub string) (*core.Record, error) {
	u, err := app.FindFirstRecordByData("users", "yardSub", sub)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("find person %s: %w", sub, err)
	}
	return u, nil
}

// findOwner is the owner, or nil when there is none yet.
func findOwner(app core.App) (*core.Record, error) {
	owner, err := accounts.FindOwner(app)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("find owner: %w", err)
	}
	return owner, nil
}

// Upsert applies a person: finds the account by sub (or links the owner the setup claim made), creates it without a
// usable password when new, updates name, e-mail and role, and applies enabled. The owner is always enabled and keeps
// the owner role; a pushed account is never the owner by being first, only role "owner" makes one.
func (p *People) Upsert(app core.App, sub string, in Input) (Person, *core.Record, error) {
	if err := in.validate(sub); err != nil {
		return Person{}, nil, err
	}
	var out *core.Record
	err := app.RunInTransaction(func(tx core.App) error {
		user, err := FindPerson(tx, sub)
		if err != nil {
			return err
		}
		if in.Role == "owner" && (user == nil || !user.GetBool("owner")) {
			owner, err := findOwner(tx)
			if err != nil {
				return err
			}
			linked := owner != nil && owner.GetString("yardSub") != "" && owner.GetString("yardSub") != sub
			switch {
			case user == nil && linked:
				return conflict(p.Name + " already has an owner linked to another person.")
			case user == nil:
				user = owner // the owner the setup claim made, whatever its e-mail; nil when there is none yet
			case p.RefuseOwnerPromotion:
				return conflict(p.Name + " already has an owner.")
			case owner != nil && owner.GetString("yardSub") != sub:
				return conflict(p.Name + " already has an owner linked to another person.")
			}
		}
		if user != nil && user.GetBool("owner") && in.Role != "owner" {
			return conflict("The owner keeps the owner role.")
		}
		if user != nil && p.CheckAccount != nil {
			if err := p.CheckAccount(user); err != nil {
				return err
			}
		}
		var otherID string
		if err := tx.DB().NewQuery(`SELECT id FROM users WHERE LOWER(email) = LOWER({:e}) LIMIT 1`).Bind(dbx.Params{"e": in.Email}).Row(&otherID); err == nil && (user == nil || otherID != user.Id) {
			return conflictEmail()
		}
		enabled := in.Enabled == nil || *in.Enabled
		if in.Role == "owner" || (user != nil && user.GetBool("owner")) {
			enabled = true
		}
		if user == nil && p.Create != nil {
			if user, err = p.Create(tx, sub, in, randomPassword()); err != nil {
				return saveError(sub, err)
			}
			if !enabled {
				user.Set("disabled", true)
				if err := tx.Save(user); err != nil {
					return fmt.Errorf("save person %s: %w", sub, err)
				}
			}
		} else if user, err = p.save(tx, user, sub, in, enabled); err != nil {
			return err
		}
		out = user
		if p.AfterSave != nil {
			return p.AfterSave(tx, user, in.Role)
		}
		return nil
	})
	if err != nil {
		return Person{}, nil, err
	}
	if p.AccessChanged != nil {
		p.AccessChanged(out.Id, !out.GetBool("disabled"))
	}
	if p.Changed != nil {
		p.Changed(app)
	}
	return personOf(out), out, nil
}

// save creates the account in the plain way (user nil) or updates it, and returns it.
func (p *People) save(tx core.App, user *core.Record, sub string, in Input, enabled bool) (*core.Record, error) {
	created := user == nil
	if created {
		col, err := tx.FindCollectionByNameOrId("users")
		if err != nil {
			return nil, fmt.Errorf("find users collection: %w", err)
		}
		user = core.NewRecord(col)
		user.SetPassword(randomPassword())
		user.SetVerified(true)
		user.Set("yardSub", sub)
		user.Set("owner", in.Role == "owner")
	} else if p.BeforeUpdate != nil {
		p.BeforeUpdate(user, in)
	}
	wasDisabled := user.GetBool("disabled")
	user.SetEmail(in.Email)
	user.Set("name", in.Name)
	user.Set("yardSub", sub)
	user.Set("admin", in.Role == "admin" || (p.OwnerIsAdmin && in.Role == "owner"))
	user.Set("disabled", !enabled)
	if !enabled && !wasDisabled && !created {
		user.RefreshTokenKey() // ends every session; device passwords check `disabled`
	}
	if err := tx.Save(user); err != nil {
		return nil, saveError(sub, err)
	}
	return user, nil
}

// randomPassword is an unusable password for an account that signs in through Yard only.
func randomPassword() string {
	pw := make([]byte, 32)
	_, _ = rand.Read(pw) // crypto/rand.Read never fails (Go 1.24+)
	return hex.EncodeToString(pw)
}

// Remove deletes the account linked to sub (Delete, or app.Delete). The owner cannot be removed. An unknown sub is
// not an error. AccessChanged is told before the removal and Changed after it.
func (p *People) Remove(ctx context.Context, app core.App, sub string, keep bool) error {
	user, err := FindPerson(app, sub)
	if err != nil || user == nil {
		return err
	}
	if user.GetBool("owner") {
		return conflict("The owner cannot be removed.")
	}
	if p.AccessChanged != nil {
		p.AccessChanged(user.Id, false)
	}
	if p.Delete != nil {
		err = p.Delete(ctx, app, user, keep)
	} else if err = app.Delete(user); err != nil {
		err = fmt.Errorf("delete person %s: %w", sub, err)
	}
	if err != nil {
		return err
	}
	if p.Changed != nil {
		p.Changed(app)
	}
	return nil
}
