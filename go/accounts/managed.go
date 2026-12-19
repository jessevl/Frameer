// @file managed.go
// @description What a managed start makes true about accounts: the only superuser is the database admin (dbadmin@<client id>.yard.local) (never the owner's mirror a standalone or older start left behind), and the users collection signs in with neither OTP nor OAuth2.
// Used by: each app's internal/server (OnServe, after the migrations ran), with the app's database admin e-mail.
package accounts

import (
	"fmt"
	"log/slog"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// ManagedStart runs at every managed start, once, before the server answers: PurgeStraySuperusers and LockUserAuthMethods.
func ManagedStart(app core.App, dbAdminEmail string, log *slog.Logger) error {
	if err := PurgeStraySuperusers(app, dbAdminEmail, log); err != nil {
		return err
	}
	return LockUserAuthMethods(app)
}

// PurgeStraySuperusers deletes every superuser except the database admin (dbAdminEmail): a database first run standalone, or before
// Yard managed it, holds a superuser that mirrors the owner's e-mail and password hash, and managing the app only
// stopped the mirroring. It also removes PocketBase's temporary installer superuser (__pbinstaller@example.com).
// PocketBase refuses to delete the last superuser through hooks, so the delete skips them, as RemoveDBAdmin does.
// PocketBase makes the installer superuser only after OnServe, and only when the server's InstallerFunc is set, which
// a managed start never does, so a database without any superuser stays without one.
func PurgeStraySuperusers(app core.App, dbAdminEmail string, log *slog.Logger) error {
	all, err := app.FindAllRecords(core.CollectionNameSuperusers)
	if err != nil {
		return fmt.Errorf("list superusers: %w", err)
	}
	for _, su := range all {
		if su.Email() == dbAdminEmail {
			continue
		}
		if err := app.UnsafeWithoutHooks().Delete(su); err != nil {
			return fmt.Errorf("delete superuser %s: %w", su.Email(), err)
		}
		log.Info("removed a PocketBase superuser: under Yard only the database admin is one", "email", su.Email())
	}
	return nil
}

// LockUserAuthMethods switches OTP and OAuth2 off on the users collection. They are off by default; managed mode
// states it, so nothing but Yard's sign-in can open an account. It saves only on a change.
func LockUserAuthMethods(app core.App) error {
	col, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return fmt.Errorf("find users collection: %w", err)
	}
	if !col.OTP.Enabled && !col.OAuth2.Enabled {
		return nil
	}
	col.OTP.Enabled = false
	col.OAuth2.Enabled = false
	if err := app.Save(col); err != nil {
		return fmt.Errorf("lock the users collection's sign-in methods: %w", err)
	}
	return nil
}
