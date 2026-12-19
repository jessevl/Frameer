// @file hooks.go
// @description The owner of the server and its PocketBase superuser: the first user is the owner, and every save of the owner mirrors e-mail and password hash into one `_superusers` record.
// Used by: each app's internal/server (RegisterHooks, EnsureOwnerSuperuser) and its accounts package (start-time owner and password reset).
//
// One account contract with Yard and the other suite apps: the owner is the person who
// runs the server, signs in to the app and, with the same e-mail and password, to PocketBase's dashboard. Nothing
// else creates or changes that superuser. The hooks run at execute level, inside the save's own transaction, so the
// claim's server-side save, a sign-up, a settings change and PocketBase's own e-mail-change and reset saves all pass here.
package accounts

import (
	"fmt"
	"log/slog"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// RegisterHooks binds the owner hooks to app. Standalone, every save of the owner also mirrors it into the
// superuser. Managed by Yard nothing mirrors: the superuser is its own account, see dbadmin.go.
func RegisterHooks(app core.App, managed bool) {
	// A hidden field cannot be set by non-superusers through the API (PocketBase drops it from the body), so no
	// request hook is needed to protect `owner`; each app's tests pin that its `owner` is hidden.
	app.OnRecordCreateExecute("users").BindFunc(func(e *core.RecordEvent) error {
		// The first account becomes the owner, except a person Yard pushed: under Yard only the owner role
		// makes an owner, so a member pushed before the claim was spent never takes the owner's place. An app
		// without `users.yardSub` (Lighthouse) reads "" here, so its first account is always the owner.
		if e.Record.GetString("yardSub") == "" && !hasOwner(e.App) {
			e.Record.Set("owner", true)
		}
		if err := e.Next(); err != nil {
			return err
		}
		if managed {
			return nil
		}
		return mirror(e.App, e.Record, "")
	})
	app.OnRecordUpdateExecute("users").BindFunc(func(e *core.RecordEvent) error {
		// The stored e-mail, read before the save: Original() is empty on a record that was created in memory and saved again.
		prev := ""
		if e.Record.GetBool("owner") {
			if stored, err := e.App.FindRecordById("users", e.Record.Id); err == nil {
				prev = stored.Email()
			}
		}
		if err := e.Next(); err != nil {
			return err
		}
		if managed {
			return nil
		}
		return mirror(e.App, e.Record, prev)
	})
}

// FindOwner returns the owner, or an error when the server has none yet.
func FindOwner(app core.App) (*core.Record, error) {
	return app.FindFirstRecordByData("users", "owner", true)
}

func hasOwner(app core.App) bool {
	var one int
	return app.DB().NewQuery(`SELECT 1 FROM users WHERE owner = 1 LIMIT 1`).Row(&one) == nil
}

// mirror copies the owner's e-mail and password hash to the owner's superuser, creating it on first use. A superuser
// that already has the new e-mail is the one updated, so an operator's own account is adopted instead of failing on
// the unique e-mail. prevEmail is the owner's e-mail before this save. Sessions of the superuser end when e-mail or password change. Other users touch nothing.
func mirror(app core.App, user *core.Record, prevEmail string) error {
	if !user.GetBool("owner") {
		return nil
	}
	hash := user.GetString("password:hash")
	if hash == "" {
		return nil
	}
	target, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, user.Email())
	if err != nil {
		if prevEmail != "" {
			target, _ = app.FindAuthRecordByEmail(core.CollectionNameSuperusers, prevEmail)
		}
	}
	if target == nil {
		_, err := writeSuperuser(app, user, nil)
		return err
	}
	if target.Email() == user.Email() && target.GetString("password:hash") == hash {
		return nil
	}
	_, err = writeSuperuser(app, user, target)
	return err
}

// writeSuperuser gives target (nil: a new record) the owner's e-mail and password hash and saves it.
func writeSuperuser(app core.App, owner, target *core.Record) (bool, error) {
	if target == nil {
		col, err := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
		if err != nil {
			return false, fmt.Errorf("find superusers collection: %w", err)
		}
		target = core.NewRecord(col)
	}
	changed := !target.IsNew()
	target.SetEmail(owner.Email())
	target.SetRaw(core.FieldNamePassword, &core.PasswordFieldValue{Hash: owner.GetString("password:hash")})
	if changed {
		target.RefreshTokenKey()
	}
	if err := app.Save(target); err != nil {
		return false, fmt.Errorf("mirror owner %s to superuser: %w", owner.Email(), err)
	}
	return true, nil
}

// EnsureOwnerSuperuser creates the owner's superuser at start when none has the owner's e-mail, for a database whose
// owner was written without the hooks (an older migration, restored data, SQL) and has not been saved since. It never changes an existing superuser, so a
// password set with `superuser upsert` survives a restart.
func EnsureOwnerSuperuser(app core.App, log *slog.Logger) error {
	owner, err := FindOwner(app)
	if err != nil || owner.Email() == "" || owner.GetString("password:hash") == "" {
		return nil // no owner yet, or nothing to mirror
	}
	if _, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, owner.Email()); err == nil {
		return nil
	}
	if _, err := writeSuperuser(app, owner, nil); err != nil {
		return err
	}
	log.Info("created the PocketBase superuser of the owner", "email", owner.Email())
	return nil
}
