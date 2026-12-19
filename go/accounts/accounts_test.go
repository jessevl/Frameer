// @file accounts_test.go
// @description Tests the owner hook and the owner superuser mirror (Drift's, Lighthouse's and Reel's cases), the database admin under Yard and the managed start, against a temporary PocketBase app. The apps keep their tests of start-time accounts, the password reset and the wired server.
package accounts

import (
	"bytes"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
)

const dbAdmin = "dbadmin@drift.yard.local"

// newApp is a fresh PocketBase app whose users collection has the hidden fields the apps add (owner, yardSub), with
// the owner hooks bound.
func newApp(t *testing.T, managed bool) *tests.TestApp {
	t.Helper()
	app, err := tests.NewTestApp(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(app.Cleanup)
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	users.Fields.Add(&core.BoolField{Name: "owner", Hidden: true}, &core.TextField{Name: "yardSub", Hidden: true, Max: 64})
	if err := app.Save(users); err != nil {
		t.Fatal(err)
	}
	RegisterHooks(app, managed)
	return app
}

func newUser(t *testing.T, app core.App, email, password string) *core.Record {
	t.Helper()
	col, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	u := core.NewRecord(col)
	u.SetEmail(email)
	u.SetPassword(password)
	u.SetVerified(true)
	if err := app.Save(u); err != nil {
		t.Fatalf("create %s: %v", email, err)
	}
	return u
}

func superusers(t *testing.T, app core.App) []*core.Record {
	t.Helper()
	all, err := app.FindAllRecords(core.CollectionNameSuperusers)
	if err != nil {
		t.Fatal(err)
	}
	return all
}

func isOwner(t *testing.T, app core.App, u *core.Record) bool {
	t.Helper()
	fresh, err := app.FindRecordById("users", u.Id)
	if err != nil {
		t.Fatal(err)
	}
	return fresh.GetBool("owner")
}

func superuser(t *testing.T, app core.App, email string) *core.Record {
	t.Helper()
	r, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email)
	if err != nil {
		t.Fatalf("no superuser %s: %v", email, err)
	}
	return r
}

func addSuperuser(t *testing.T, app core.App, email, password string) *core.Record {
	t.Helper()
	col, _ := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	su := core.NewRecord(col)
	su.SetEmail(email)
	su.SetPassword(password)
	if err := app.Save(su); err != nil {
		t.Fatal(err)
	}
	return su
}

func logger() (*slog.Logger, *bytes.Buffer) {
	var buf bytes.Buffer
	return slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})), &buf
}

// --- the owner and the mirror ---

func TestFirstUserIsTheOwnerAndTheSecondIsNot(t *testing.T) {
	app := newApp(t, false)
	first := newUser(t, app, "first@example.com", "password1234")
	second := newUser(t, app, "second@example.com", "password1234")
	if !isOwner(t, app, first) || isOwner(t, app, second) {
		t.Fatal("the first user must be the owner and the second must not")
	}
	if got := superusers(t, app); len(got) != 1 || got[0].Email() != "first@example.com" {
		t.Fatalf("superusers = %d, want only the owner's", len(got))
	}
	su := superuser(t, app, "first@example.com")
	if su.GetString("password:hash") != first.GetString("password:hash") || !su.ValidatePassword("password1234") {
		t.Error("the superuser does not carry the owner's password hash")
	}
	if owner, err := FindOwner(app); err != nil || owner.Id != first.Id {
		t.Errorf("FindOwner = %v, %v", owner, err)
	}
}

func TestAPersonYardPushedIsNeverOwnerByBeingFirst(t *testing.T) {
	app := newApp(t, true)
	col, _ := app.FindCollectionByNameOrId("users")
	pushed := core.NewRecord(col)
	pushed.SetEmail("member@example.com")
	pushed.SetPassword("password1234")
	pushed.Set("yardSub", "sanne1")
	if err := app.Save(pushed); err != nil {
		t.Fatal(err)
	}
	if isOwner(t, app, pushed) {
		t.Error("a member Yard pushed before the claim became the owner")
	}
	if _, err := FindOwner(app); err == nil {
		t.Error("FindOwner found an owner")
	}
	claimed := newUser(t, app, "owner@example.com", "password1234")
	if !isOwner(t, app, claimed) {
		t.Error("the claim's account is not the owner")
	}
}

func TestOwnerSuperuserFollowsPasswordAndEmail(t *testing.T) {
	app := newApp(t, false)
	owner := newUser(t, app, "owner@example.com", "password1234")
	oldKey := superuser(t, app, "owner@example.com").TokenKey()

	owner.SetPassword("another password")
	if err := app.Save(owner); err != nil {
		t.Fatal(err)
	}
	su := superuser(t, app, "owner@example.com")
	if !su.ValidatePassword("another password") || su.ValidatePassword("password1234") {
		t.Fatal("the superuser did not follow the password change")
	}
	if su.TokenKey() == oldKey {
		t.Error("the superuser's sessions did not end")
	}

	// A record loaded again (Original() set) and one saved again from memory both carry the e-mail over.
	owner, _ = app.FindRecordById("users", owner.Id)
	owner.SetEmail("renamed@example.com")
	if err := app.Save(owner); err != nil {
		t.Fatal(err)
	}
	if got := superusers(t, app); len(got) != 1 || got[0].Email() != "renamed@example.com" || !got[0].ValidatePassword("another password") {
		t.Fatalf("the superuser did not follow the e-mail change: %d records", len(got))
	}
	owner.SetEmail("again@example.com")
	if err := app.Save(owner); err != nil {
		t.Fatal(err)
	}
	if got := superusers(t, app); len(got) != 1 || got[0].Email() != "again@example.com" {
		t.Fatalf("the superuser did not follow a second e-mail change: %d records", len(got))
	}
}

func TestNonOwnerChangesTouchNoSuperuser(t *testing.T) {
	app := newApp(t, false)
	newUser(t, app, "owner@example.com", "password1234")
	other := newUser(t, app, "other@example.com", "password1234")
	before := superuser(t, app, "owner@example.com")

	other.SetPassword("changed password")
	other.SetEmail("other2@example.com")
	if err := app.Save(other); err != nil {
		t.Fatal(err)
	}
	after := superusers(t, app)
	if len(after) != 1 || after[0].Email() != "owner@example.com" || after[0].GetString("password:hash") != before.GetString("password:hash") || after[0].TokenKey() != before.TokenKey() {
		t.Fatal("a non-owner change touched the superuser")
	}
}

func TestMirrorAdoptsASuperuserWithTheNewEmail(t *testing.T) {
	app := newApp(t, false)
	owner := newUser(t, app, "owner@example.com", "password1234")
	addSuperuser(t, app, "ops@example.com", "operator password")
	owner.SetEmail("ops@example.com")
	if err := app.Save(owner); err != nil {
		t.Fatalf("e-mail change with an existing superuser must not fail: %v", err)
	}
	if !superuser(t, app, "ops@example.com").ValidatePassword("password1234") {
		t.Error("the existing superuser was not updated")
	}
}

func TestManagedMirrorsNothing(t *testing.T) {
	app := newApp(t, true)
	owner := newUser(t, app, "owner@example.com", "password1234")
	if !isOwner(t, app, owner) {
		t.Fatal("managed: the first account is still the owner")
	}
	owner.SetPassword("another password")
	if err := app.Save(owner); err != nil {
		t.Fatal(err)
	}
	if n := len(superusers(t, app)); n != 0 {
		t.Errorf("managed: %d superusers, want none", n)
	}
}

func TestEnsureOwnerSuperuser(t *testing.T) {
	// An owner that has no superuser, as an older migration or restored data leaves it.
	ownerWithoutSuperuser := func(t *testing.T) (*tests.TestApp, *core.Record) {
		app := newApp(t, false)
		owner := newUser(t, app, "owner@example.com", "password1234")
		// Raw SQL: PocketBase refuses to delete the only superuser through the model.
		if _, err := app.DB().NewQuery(`DELETE FROM _superusers`).Execute(); err != nil {
			t.Fatal(err)
		}
		return app, owner
	}

	t.Run("creates it when missing, with the owner's hash, and says so", func(t *testing.T) {
		app, owner := ownerWithoutSuperuser(t)
		log, buf := logger()
		if err := EnsureOwnerSuperuser(app, log); err != nil {
			t.Fatal(err)
		}
		su := superuser(t, app, "owner@example.com")
		if su.GetString("password:hash") != owner.GetString("password:hash") || !su.ValidatePassword("password1234") {
			t.Error("the superuser does not carry the owner's hash")
		}
		if strings.Count(buf.String(), "level=INFO") != 1 {
			t.Errorf("log = %q, want one info line", buf.String())
		}
	})

	t.Run("leaves an existing superuser with that e-mail untouched", func(t *testing.T) {
		app, _ := ownerWithoutSuperuser(t)
		addSuperuser(t, app, "owner@example.com", "set with superuser upsert")
		before := superuser(t, app, "owner@example.com").GetString("password:hash")
		log, buf := logger()
		if err := EnsureOwnerSuperuser(app, log); err != nil {
			t.Fatal(err)
		}
		if after := superuser(t, app, "owner@example.com").GetString("password:hash"); after != before {
			t.Error("the existing superuser was changed")
		}
		if buf.Len() != 0 {
			t.Errorf("logged %q", buf.String())
		}
	})

	t.Run("does nothing without an owner", func(t *testing.T) {
		app := newApp(t, false)
		log, _ := logger()
		if err := EnsureOwnerSuperuser(app, log); err != nil {
			t.Fatal(err)
		}
		if n := len(superusers(t, app)); n != 0 {
			t.Errorf("superusers = %d, want 0", n)
		}
	})
}

// --- the database admin and the managed start ---

func TestDBAdminIsSetOnlyWithinThePasswordBounds(t *testing.T) {
	app := newApp(t, true)
	if DBAdminEnabled(app, dbAdmin) {
		t.Fatal("enabled before it was set")
	}
	for _, bad := range []string{"", "seven77", strings.Repeat("x", 72), strings.Repeat("é", 36)} {
		if _, err := SetDBAdmin(app, dbAdmin, bad); !errors.Is(err, ErrDBAdminPassword) {
			t.Errorf("%d bytes: %v, want ErrDBAdminPassword", len(bad), err)
		}
	}
	if DBAdminEnabled(app, dbAdmin) {
		t.Fatal("a refused password made the database admin")
	}
	email, err := SetDBAdmin(app, dbAdmin, "eight888")
	if err != nil || email != dbAdmin || !DBAdminEnabled(app, dbAdmin) {
		t.Fatalf("SetDBAdmin = %q, %v", email, err)
	}
	key := superuser(t, app, dbAdmin).TokenKey()
	if _, err := SetDBAdmin(app, dbAdmin, strings.Repeat("y", 71)); err != nil {
		t.Fatal(err)
	}
	su := superuser(t, app, dbAdmin)
	if !su.ValidatePassword(strings.Repeat("y", 71)) || su.TokenKey() == key {
		t.Error("a new password must replace the old one and end its sessions")
	}
	if DBAdminEnabled(app, "dbadmin@reel.yard.local") {
		t.Error("another app's e-mail counts as enabled")
	}
	if err := RemoveDBAdmin(app, dbAdmin); err != nil || DBAdminEnabled(app, dbAdmin) {
		t.Fatalf("remove the only superuser: %v", err)
	}
	if err := RemoveDBAdmin(app, dbAdmin); err != nil {
		t.Errorf("remove when none: %v", err)
	}
}

func TestManagedStartKeepsOnlyTheDatabaseAdmin(t *testing.T) {
	app := newApp(t, false)
	newUser(t, app, "owner@example.com", "password1234") // standalone: mirrored to a superuser
	if _, err := SetDBAdmin(app, dbAdmin, "a long enough password"); err != nil {
		t.Fatal(err)
	}
	// Last: PocketBase drops its installer superuser when another one is created.
	addSuperuser(t, app, "__pbinstaller@example.com", "installer password")
	log, buf := logger()
	if err := ManagedStart(app, dbAdmin, log); err != nil {
		t.Fatal(err)
	}
	if got := superusers(t, app); len(got) != 1 || got[0].Email() != dbAdmin {
		t.Fatalf("superusers after a managed start: %d, want only %s", len(got), dbAdmin)
	}
	if strings.Count(buf.String(), "removed a PocketBase superuser") != 2 {
		t.Errorf("log = %q, want two removals", buf.String())
	}
	// Without a database admin none is left; a second start changes nothing.
	if err := RemoveDBAdmin(app, dbAdmin); err != nil {
		t.Fatal(err)
	}
	addSuperuser(t, app, "owner@example.com", "password1234")
	if err := PurgeStraySuperusers(app, dbAdmin, log); err != nil {
		t.Fatal(err)
	}
	if n := len(superusers(t, app)); n != 0 {
		t.Errorf("superusers = %d, want 0", n)
	}
	if err := ManagedStart(app, dbAdmin, log); err != nil {
		t.Errorf("a start with nothing to do: %v", err)
	}
}

func TestLockUserAuthMethods(t *testing.T) {
	app := newApp(t, true)
	col, _ := app.FindCollectionByNameOrId("users")
	col.OTP.Enabled = true
	col.OAuth2.Enabled = true
	if err := app.Save(col); err != nil {
		t.Fatal(err)
	}
	if err := LockUserAuthMethods(app); err != nil {
		t.Fatal(err)
	}
	col, _ = app.FindCollectionByNameOrId("users")
	if col.OTP.Enabled || col.OAuth2.Enabled {
		t.Errorf("OTP %v, OAuth2 %v, want both off", col.OTP.Enabled, col.OAuth2.Enabled)
	}
	updated := col.Updated
	if err := LockUserAuthMethods(app); err != nil {
		t.Fatal(err)
	}
	if col, _ = app.FindCollectionByNameOrId("users"); col.Updated != updated {
		t.Error("an unchanged collection was saved again")
	}
}
