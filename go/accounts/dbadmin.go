// @file dbadmin.go
// @description The PocketBase superuser under Yard: its own account, never the owner's mirror. It does not exist until the owner switches "Database admin" on in Yard, which pushes a password (PUT /api/suite/dbadmin); switching it off removes it. The e-mail is the app's and fixed for good: dbadmin@<client id>.yard.local (dbadmin@drift.yard.local).
// Used by: each app's accounts package, which binds its e-mail (the dbadmin push routes, <PREFIX>_RESET_ADMIN_PASSWORD under Yard).
package accounts

import (
	"errors"
	"fmt"
	"unicode/utf8"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// ErrDBAdminPassword is a password that is too short or too long for PocketBase.
var ErrDBAdminPassword = errors.New("the password must be 8 characters to 71 bytes")

// DBAdminEnabled reports whether the database admin with the app's fixed e-mail exists.
func DBAdminEnabled(app core.App, email string) bool {
	_, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email)
	return err == nil
}

// SetDBAdmin creates the database admin, or sets its password (which ends its sessions), and returns its e-mail.
func SetDBAdmin(app core.App, email, password string) (string, error) {
	if utf8.RuneCountInString(password) < 8 || len(password) > 71 {
		return "", ErrDBAdminPassword
	}
	target, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email)
	if err != nil {
		col, err := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
		if err != nil {
			return "", fmt.Errorf("find superusers collection: %w", err)
		}
		target = core.NewRecord(col)
		target.SetEmail(email)
	} else {
		target.RefreshTokenKey()
	}
	target.SetPassword(password)
	if err := app.Save(target); err != nil {
		return "", fmt.Errorf("save the database admin: %w", err)
	}
	return email, nil
}

// RemoveDBAdmin deletes the database admin. It is not an error when there is none.
func RemoveDBAdmin(app core.App, email string) error {
	target, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email)
	if err != nil {
		return nil
	}
	// PocketBase refuses to delete the last superuser in a delete hook; under Yard "off" means none at all.
	return app.UnsafeWithoutHooks().Delete(target)
}
