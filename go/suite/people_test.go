// @file people_test.go
// @description Tests of the people Yard pushes and the account routes against a temporary PocketBase app: validation, create, update, disable, the owner rules, the e-mail conflict, removal, and every People option (OwnerIsAdmin, RefuseOwnerPromotion, ListFilter, CheckAccount, Create, BeforeUpdate, AfterSave, AccessChanged, Changed, Delete). The apps keep their tests of the wired server.
package suite

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"
)

// newPeopleApp is newApp with the account fields the apps have (name, owner, admin).
func newPeopleApp(t *testing.T) *tests.TestApp {
	t.Helper()
	app := newApp(t)
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	users.Fields.Add(&core.BoolField{Name: "owner"}, &core.BoolField{Name: "admin"})
	if err := app.Save(users); err != nil {
		t.Fatal(err)
	}
	return app
}

// account saves an account that is not pushed: the setup claim's owner, or one made in the app.
func account(t *testing.T, app core.App, email, sub string, owner bool) *core.Record {
	t.Helper()
	u := newUser(t, app, email, sub, false)
	u.Set("owner", owner)
	u.Set("name", strings.Split(email, "@")[0])
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	return u
}

func in(name, email, role string) Input { return Input{Name: name, Email: email, Role: role} }

func off() *bool { f := false; return &f }

// apiErr asserts err is an API error with the status and message (PocketBase capitalises the first letter).
func apiErr(t *testing.T, err error, status int, msg string) {
	t.Helper()
	var ae *router.ApiError
	if !errors.As(err, &ae) || ae.Status != status || (msg != "" && !strings.EqualFold(ae.Message, msg)) {
		t.Fatalf("err = %v, want %d %q", err, status, msg)
	}
}

func reload(t *testing.T, app core.App, id string) *core.Record {
	t.Helper()
	u, err := app.FindRecordById("users", id)
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func TestUpsertValidates(t *testing.T) {
	app := newPeopleApp(t)
	p := &People{Name: "Drift"}
	for _, c := range []struct {
		sub string
		in  Input
		msg string
	}{
		{"bad sub!", in("Sanne", "s@example.com", "member"), "sub must be 1 to 64 characters of letters, digits, _ or -."},
		{strings.Repeat("a", 65), in("Sanne", "s@example.com", "member"), "sub must be 1 to 64 characters of letters, digits, _ or -."},
		{"s1", in("  ", "s@example.com", "member"), "name must be 1 to 80 characters."},
		{"s1", in(strings.Repeat("n", 81), "s@example.com", "member"), "name must be 1 to 80 characters."},
		{"s1", in("Sanne", "Sanne <s@example.com>", "member"), "email must be a valid address of at most 254 characters."},
		{"s1", in("Sanne", "s@example.com", "guest"), "role must be owner, admin or member."},
	} {
		_, _, err := p.Upsert(app, c.sub, c.in)
		apiErr(t, err, http.StatusBadRequest, c.msg)
	}
}

func TestUpsertCreatesUpdatesAndDisables(t *testing.T) {
	app := newPeopleApp(t)
	p := &People{Name: "Drift"}
	person, u, err := p.Upsert(app, "s1", in(" Sanne ", " sanne@example.com ", "member"))
	if err != nil {
		t.Fatal(err)
	}
	if person.Sub == nil || *person.Sub != "s1" || person.Name != "Sanne" || person.Email != "sanne@example.com" || person.Role != "member" || !person.Enabled {
		t.Fatalf("person = %+v", person)
	}
	if !u.Verified() || u.GetBool("owner") || u.GetBool("admin") || u.ValidatePassword("") {
		t.Fatalf("created = %v", u)
	}
	if person, _, err = p.Upsert(app, "s1", in("Sanne B", "sanne@example.com", "admin")); err != nil || person.Role != "admin" || person.Name != "Sanne B" {
		t.Fatalf("update = %+v, %v", person, err)
	}
	key := reload(t, app, u.Id).TokenKey()
	push := in("Sanne B", "sanne@example.com", "admin")
	push.Enabled = off()
	if person, _, err = p.Upsert(app, "s1", push); err != nil || person.Enabled {
		t.Fatalf("disable = %+v, %v", person, err)
	}
	if got := reload(t, app, u.Id); !got.GetBool("disabled") || got.TokenKey() == key {
		t.Fatal("disabling kept the sessions")
	}
	// A new account pushed disabled is disabled from the start.
	if person, _, err = p.Upsert(app, "s2", Input{Name: "Bram", Email: "bram@example.com", Role: "member", Enabled: off()}); err != nil || person.Enabled {
		t.Fatalf("new disabled = %+v, %v", person, err)
	}
}

func TestOwnerIsAdmin(t *testing.T) {
	for _, ownerIsAdmin := range []bool{false, true} {
		app := newPeopleApp(t)
		p := &People{Name: "Reel", OwnerIsAdmin: ownerIsAdmin}
		_, u, err := p.Upsert(app, "o1", in("Olga", "olga@example.com", "owner"))
		if err != nil {
			t.Fatal(err)
		}
		if !u.GetBool("owner") || u.GetBool("admin") != ownerIsAdmin {
			t.Errorf("OwnerIsAdmin %v: owner %v admin %v", ownerIsAdmin, u.GetBool("owner"), u.GetBool("admin"))
		}
		if _, u, _ = p.Upsert(app, "a1", in("Ada", "ada@example.com", "admin")); !u.GetBool("admin") {
			t.Error("an admin is not admin")
		}
	}
}

func TestOwnerRules(t *testing.T) {
	app := newPeopleApp(t)
	p := &People{Name: "Drift"}
	claimed := account(t, app, "first@example.com", "", true)

	// The owner the setup claim made is linked, whatever its e-mail, and stays enabled.
	push := in("Olga", "olga@example.com", "owner")
	push.Enabled = off()
	_, u, err := p.Upsert(app, "o1", push)
	if err != nil || u.Id != claimed.Id || u.GetString("yardSub") != "o1" || u.Email() != "olga@example.com" || u.GetBool("disabled") {
		t.Fatalf("link = %v, %v", u, err)
	}
	_, _, err = p.Upsert(app, "o2", in("Otto", "otto@example.com", "owner"))
	apiErr(t, err, http.StatusConflict, "Drift already has an owner linked to another person.")
	_, _, err = p.Upsert(app, "o1", in("Olga", "olga@example.com", "admin"))
	apiErr(t, err, http.StatusConflict, "The owner keeps the owner role.")
	apiErr(t, p.Remove(context.Background(), app, "o1", true), http.StatusConflict, "The owner cannot be removed.")
}

func TestPromotionToOwner(t *testing.T) {
	for _, refuse := range []bool{false, true} {
		app := newPeopleApp(t)
		p := &People{Name: "Harbour", RefuseOwnerPromotion: refuse}
		if _, _, err := p.Upsert(app, "m1", in("Mila", "mila@example.com", "member")); err != nil {
			t.Fatal(err)
		}
		// No owner yet: refused only with the option. Without it the account stays as it was (not the owner).
		_, u, err := p.Upsert(app, "m1", in("Mila", "mila@example.com", "owner"))
		if refuse {
			apiErr(t, err, http.StatusConflict, "Harbour already has an owner.")
		} else if err != nil || u.GetBool("owner") {
			t.Fatalf("no owner yet: %v, %v", u, err)
		}
		// An owner linked to another person: refused either way, with the option's text.
		if _, _, err := p.Upsert(app, "o1", in("Olga", "olga@example.com", "owner")); err != nil {
			t.Fatal(err)
		}
		_, _, err = p.Upsert(app, "m1", in("Mila", "mila@example.com", "owner"))
		want := "Harbour already has an owner linked to another person."
		if refuse {
			want = "Harbour already has an owner."
		}
		apiErr(t, err, http.StatusConflict, want)
	}
}

func TestEmailBelongingToAnotherAccountIs409(t *testing.T) {
	app := newPeopleApp(t)
	p := &People{Name: "Drift"}
	account(t, app, "taken@example.com", "", false)
	_, _, err := p.Upsert(app, "s1", in("Sanne", "TAKEN@example.com", "member"))
	apiErr(t, err, http.StatusConflict, "That e-mail address belongs to another account.")
	if data := err.(*router.ApiError).Data["email"]; data == nil {
		t.Fatal("no field error")
	}
}

func TestSaveError(t *testing.T) {
	plain := errors.New("disk full")
	other := router.NewForbiddenError("no", nil)
	for _, c := range []struct {
		err    error
		status int
	}{
		{router.NewBadRequestError("Failed to save: email: Value must be unique.", nil), http.StatusConflict},
		{errors.New("email: Value must be unique."), http.StatusConflict},
		{errors.New("UNIQUE constraint failed: users.Email"), http.StatusConflict},
		{other, http.StatusForbidden},
	} {
		apiErr(t, saveError("s1", c.err), c.status, "")
	}
	if got := saveError("s1", plain); !errors.Is(got, plain) || got.Error() != "save person s1: disk full" {
		t.Fatalf("plain = %v", got)
	}
}

func TestCheckAccountAndBeforeUpdate(t *testing.T) {
	app := newPeopleApp(t)
	var seen []string
	p := &People{
		Name: "Harbour",
		CheckAccount: func(u *core.Record) error {
			if u.GetString("name") == "kid" {
				return conflict("That account is not an adult of the household.")
			}
			return nil
		},
		BeforeUpdate: func(u *core.Record, in Input) { seen = append(seen, u.GetString("name")+">"+in.Name) },
	}
	if _, _, err := p.Upsert(app, "s1", in("Sanne", "sanne@example.com", "member")); err != nil {
		t.Fatal(err)
	}
	if _, _, err := p.Upsert(app, "s1", in("Sanne B", "sanne@example.com", "member")); err != nil {
		t.Fatal(err)
	}
	if strings.Join(seen, ",") != "Sanne>Sanne B" {
		t.Fatalf("BeforeUpdate saw %v (only the update, before the new name)", seen)
	}
	kid := account(t, app, "kid@example.com", "k1", false)
	_, _, err := p.Upsert(app, "k1", in("Kid", "kid@example.com", "member"))
	apiErr(t, err, http.StatusConflict, "That account is not an adult of the household.")
	if reload(t, app, kid.Id).GetString("name") != "kid" {
		t.Fatal("a refused account changed")
	}
}

func TestCreateHookAndAfterSave(t *testing.T) {
	app := newPeopleApp(t)
	var password string
	var after []string
	failAfter := false
	p := &People{
		Name: "Harbour",
		Create: func(tx core.App, sub string, in Input, pw string) (*core.Record, error) {
			if in.Email == "bad@example.com" {
				return nil, errors.New("email: invalid")
			}
			password = pw
			col, _ := tx.FindCollectionByNameOrId("users")
			u := core.NewRecord(col)
			u.SetEmail(in.Email)
			u.SetPassword(pw)
			u.Set("name", "made:"+in.Name)
			u.Set("yardSub", sub)
			return u, tx.Save(u)
		},
		AfterSave: func(tx core.App, u *core.Record, role string) error {
			after = append(after, u.GetString("yardSub")+":"+role)
			if failAfter {
				return errors.New("membership failed")
			}
			return nil
		},
	}
	push := in("Sanne", "sanne@example.com", "member")
	push.Enabled = off()
	_, u, err := p.Upsert(app, "s1", push)
	if err != nil || u.GetString("name") != "made:Sanne" || !u.GetBool("disabled") || len(password) != 64 || !u.ValidatePassword(password) {
		t.Fatalf("create = %v, %v (password %q)", u, err, password)
	}
	// The plain update runs for an existing account.
	if _, u, err = p.Upsert(app, "s1", in("Sanne", "sanne@example.com", "admin")); err != nil || u.GetString("name") != "Sanne" || !u.GetBool("admin") {
		t.Fatalf("update = %v, %v", u, err)
	}
	_, _, err = p.Upsert(app, "s2", in("Bad", "bad@example.com", "member"))
	apiErr(t, err, http.StatusConflict, "That e-mail address belongs to another account.")
	failAfter = true
	if _, _, err = p.Upsert(app, "s3", in("Cas", "cas@example.com", "member")); err == nil || err.Error() != "membership failed" {
		t.Fatalf("AfterSave error = %v", err)
	}
	if u, _ := FindPerson(app, "s3"); u != nil {
		t.Fatal("a failed AfterSave kept the account")
	}
	if strings.Join(after, ",") != "s1:member,s1:admin,s3:member" {
		t.Fatalf("AfterSave ran for %v", after)
	}
}

func TestAccessChangedChangedAndRemove(t *testing.T) {
	app := newPeopleApp(t)
	var events []string
	p := &People{
		Name:          "Reel",
		AccessChanged: func(id string, enabled bool) { events = append(events, fmt.Sprintf("access %v", enabled)) },
		Changed:       func(core.App) { events = append(events, "changed") },
	}
	_, u, _ := p.Upsert(app, "s1", in("Sanne", "sanne@example.com", "member"))
	push := in("Sanne", "sanne@example.com", "member")
	push.Enabled = off()
	p.Upsert(app, "s1", push)
	if _, _, err := p.Upsert(app, "bad sub!", push); err == nil {
		t.Fatal("bad sub accepted")
	}
	if err := p.Remove(context.Background(), app, "nobody", true); err != nil {
		t.Fatalf("unknown sub = %v", err)
	}
	if err := p.Remove(context.Background(), app, "s1", true); err != nil {
		t.Fatal(err)
	}
	if _, err := app.FindRecordById("users", u.Id); err == nil {
		t.Fatal("not deleted")
	}
	if got := strings.Join(events, ","); got != "access true,changed,access false,changed,access false,changed" {
		t.Fatalf("events = %s", got)
	}
}

func TestDeleteHook(t *testing.T) {
	app := newPeopleApp(t)
	var keeps []bool
	changed := 0
	p := &People{
		Name:    "Drift",
		Changed: func(core.App) { changed++ },
		Delete: func(ctx context.Context, app core.App, u *core.Record, keep bool) error {
			keeps = append(keeps, keep)
			if !keep {
				return conflict("Drift has no owner yet: finish its setup first.")
			}
			return app.Delete(u)
		},
	}
	p.Upsert(app, "s1", in("Sanne", "sanne@example.com", "member"))
	changed = 0
	apiErr(t, p.Remove(context.Background(), app, "s1", false), http.StatusConflict, "Drift has no owner yet: finish its setup first.")
	if changed != 0 {
		t.Fatal("Changed ran after a failed removal")
	}
	if err := p.Remove(context.Background(), app, "s1", true); err != nil || changed != 1 {
		t.Fatalf("remove = %v, changed %d", err, changed)
	}
	if fmt.Sprint(keeps) != "[false true]" {
		t.Fatalf("keeps = %v", keeps)
	}
}

func TestListFilter(t *testing.T) {
	app := newPeopleApp(t)
	account(t, app, "owner@example.com", "", true)
	(&People{Name: "Drift"}).Upsert(app, "s1", in("Sanne", "sanne@example.com", "admin"))
	all, err := (&People{Name: "Drift"}).List(app)
	if err != nil || len(all) != 2 {
		t.Fatalf("all = %+v, %v", all, err)
	}
	admins, err := (&People{Name: "Drift", ListFilter: dbx.NewExp("admin = 1")}).List(app)
	if err != nil || len(admins) != 1 || *admins[0].Sub != "s1" || admins[0].Role != "admin" {
		t.Fatalf("filtered = %+v, %v", admins, err)
	}
	if all[0].Role != "owner" || all[0].Sub != nil {
		t.Fatalf("unlinked owner = %+v", all[0])
	}
}

// --- the account routes ---

func TestAccountRoutes(t *testing.T) {
	app := newPeopleApp(t)
	m := newManaged(t, testOpts)
	var keeps []bool
	people := &People{Name: "Drift", Delete: func(_ context.Context, app core.App, u *core.Record, keep bool) error {
		keeps = append(keeps, keep)
		return app.Delete(u)
	}}
	o := AccountRoutes{People: people, Roles: map[string]string{"admin": "Everything", "member": "Their own"}, DBAdminEmail: "dbadmin@drift.yard.local", Info: map[string]any{"restore": 1}}
	h := serve(t, app, func(r *router.Router[*core.RequestEvent]) { RegisterAccountRoutes(r, m, o) })
	key := map[string]string{"Authorization": pushHeader()}

	var info map[string]any
	json.Unmarshal(do(h, "GET", "/api/suite/info", "", nil).Body.Bytes(), &info)
	if info["managed"] != true || info["yardUrl"] != testYard || info["clientId"] != "drift" || info["public"] != false || info["restore"] != float64(1) {
		t.Fatalf("info = %v", info)
	}
	SaveGate(app, Gate{PublicOrigins: []string{"https://drift.example.net"}, SigninURL: "https://yard.example.net"})
	json.Unmarshal(do(h, "GET", "https://drift.example.net/api/suite/info", "", nil).Body.Bytes(), &info)
	if info["yardUrl"] != "https://yard.example.net" || info["public"] != true {
		t.Fatalf("public info = %v", info)
	}
	if o.Info["public"] != nil {
		t.Fatal("info wrote into the app's map")
	}

	if rec := do(h, "GET", "/api/suite/roles", "", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("roles without the key = %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/suite/roles", "", key); rec.Code != 200 || !strings.Contains(rec.Body.String(), "Their own") {
		t.Fatalf("roles = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "GET", "/api/suite/config", "", key); rec.Code != 200 || !strings.Contains(rec.Body.String(), "drift.example.net") {
		t.Fatalf("config = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/people/s1", "{", key); rec.Code != 400 || !strings.Contains(rec.Body.String(), "Send {name, email, role, enabled} as JSON.") {
		t.Fatalf("bad body = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/people/s1", `{"name":"Sanne","email":"sanne@example.com","role":"member"}`, key); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"sub":"s1"`) {
		t.Fatalf("put = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/people/s2", `{"name":"Sanne","email":"sanne@example.com","role":"member"}`, key); rec.Code != 409 {
		t.Fatalf("conflict = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "GET", "/api/suite/people", "", key); rec.Code != 200 || !strings.Contains(rec.Body.String(), "sanne@example.com") {
		t.Fatalf("people = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "DELETE", "/api/suite/people/s1?data=both", "", key); rec.Code != 400 || !strings.Contains(rec.Body.String(), "Data must be keep or delete.") {
		t.Fatalf("bad data = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "DELETE", "/api/suite/people/s1?data=delete", "", key); rec.Code != 204 {
		t.Fatalf("delete = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "DELETE", "/api/suite/people/s1", "", key); rec.Code != 204 || fmt.Sprint(keeps) != "[false]" {
		t.Fatalf("delete unknown = %d, keeps %v", rec.Code, keeps)
	}

	if rec := do(h, "GET", "/api/suite/dbadmin", "", key); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"enabled":false`) || !strings.Contains(rec.Body.String(), "dbadmin@drift.yard.local") {
		t.Fatalf("dbadmin = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/dbadmin", `{"password":"short"}`, key); rec.Code != 400 || !strings.Contains(rec.Body.String(), "8 characters") {
		t.Fatalf("short password = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/dbadmin", `{"password":"a good long password"}`, key); rec.Code != 200 || !strings.Contains(rec.Body.String(), "dbadmin@drift.yard.local") {
		t.Fatalf("set dbadmin = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "DELETE", "/api/suite/dbadmin", "", key); rec.Code != 204 {
		t.Fatalf("remove dbadmin = %d %s", rec.Code, rec.Body)
	}

	// Sign-in upserts the person the token names (a missed push heals).
	good := goodClaims()
	rec := do(h, "POST", "/api/suite/signin", signinBody(mint(good, "HS256", testKey("yard-suite-signin-v1")), good.Nonce), nil)
	if u, _ := FindPerson(app, good.Sub); rec.Code != 200 || u == nil || u.Email() != good.Email {
		t.Fatalf("signin = %d %s", rec.Code, rec.Body)
	}
}

func TestAccountRoutesStandalone(t *testing.T) {
	app := newPeopleApp(t)
	h := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
		RegisterAccountRoutes(r, nil, AccountRoutes{People: &People{Name: "Drift"}, DBAdminEmail: "dbadmin@drift.yard.local"})
	})
	if rec := do(h, "GET", "/api/suite/info", "", nil); rec.Code != 200 || strings.TrimSpace(rec.Body.String()) != `{"managed":false}` {
		t.Fatalf("info = %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "POST", "/api/suite/signin", "{}", nil); rec.Code != 404 {
		t.Errorf("signin = %d", rec.Code)
	}
	for _, path := range []string{"GET /api/suite/roles", "GET /api/suite/people", "PUT /api/suite/people/s1", "DELETE /api/suite/people/s1", "GET /api/suite/dbadmin", "GET /api/suite/config"} {
		method, url, _ := strings.Cut(path, " ")
		if rec := do(h, method, url, "{}", map[string]string{"Authorization": pushHeader()}); rec.Code != 404 {
			t.Errorf("%s = %d", path, rec.Code)
		}
	}
}
