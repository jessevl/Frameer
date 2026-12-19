// @file settings_test.go
// @description Tests of the settings store and its routes against a temporary PocketBase app: seeded values, nesting (also filtered), update, cache, lists, the user scope; (scope, key) is unique, secrets are sealed at rest and masked, an unreadable secret never comes back as its ciphertext, keys and values are bounded; the routes' admin check and member view (IsAdmin, MemberVisible). The cases of Lighthouse's and Reel's store tests; the apps keep the tests of their own keys and wiring.
package settings

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"

	"github.com/jessevl/frameer/go/secretbox"
)

var testOpts = Options{
	Box:     secretbox.New("kit settings test v1"),
	Secrets: []string{"service.password", "service.api_key"},
	Defaults: map[string]any{
		"jobs.every_minutes": 15,
		"jobs.max_tries":     3,
		"library.write_nfo":  true,
		"library.roots":      []any{"/data/a", "/data/b"},
		"service.password":   "",
		"service.api_key":    "",
	},
}

// newApp is a fresh PocketBase app with the apps' settings collection (key, JSON value, scope; (scope, key) unique).
func newApp(t *testing.T) *tests.TestApp {
	t.Helper()
	app, err := tests.NewTestApp(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(app.Cleanup)
	col := core.NewBaseCollection("settings")
	col.Fields.Add(&core.TextField{Name: "key", Required: true}, &core.JSONField{Name: "value", MaxSize: 5 << 20}, &core.TextField{Name: "scope"})
	col.AddIndex("idx_settings_scope_key", true, "scope, key", "")
	if err := app.Save(col); err != nil {
		t.Fatal(err)
	}
	return app
}

func newService(t *testing.T) *Service {
	t.Helper()
	svc := New(newApp(t), "test-secret", testOpts)
	if err := svc.Seed(); err != nil {
		t.Fatal(err)
	}
	return svc
}

func TestGetSeededSetting(t *testing.T) {
	svc := newService(t)
	if v, ok := svc.Get("jobs.every_minutes", SystemScope); !ok || v != float64(15) {
		t.Fatalf("got %v %v", v, ok)
	}
	if svc.Int("jobs.every_minutes", 0) != 15 || svc.Int("missing", 7) != 7 {
		t.Fatal("Int")
	}
	if _, ok := svc.Get("nonexistent.key", SystemScope); ok {
		t.Fatal("found a key that does not exist")
	}
	if !svc.Bool("library.write_nfo", false) || !svc.Bool("missing", true) {
		t.Fatal("Bool")
	}
}

func TestListsAndTheUserScope(t *testing.T) {
	svc := newService(t)
	if got := svc.Strings("library.roots", nil); !slices.Equal(got, []string{"/data/a", "/data/b"}) {
		t.Fatalf("Strings = %v", got)
	}
	if got := svc.Strings("missing", []string{"x"}); !slices.Equal(got, []string{"x"}) {
		t.Fatalf("Strings default = %v", got)
	}
	if err := svc.Update(map[string]any{"ids": []any{8, "x", 337}, "lang": "en"}, SystemScope); err != nil {
		t.Fatal(err)
	}
	if got := svc.Ints("ids"); !slices.Equal(got, []int{8, 337}) {
		t.Fatalf("Ints = %v", got)
	}
	if svc.UserString("u1", "lang") != "en" {
		t.Fatal("UserString does not fall back to the system value")
	}
	if err := svc.Update(map[string]any{"lang": "nl"}, UserScope("u1")); err != nil {
		t.Fatal(err)
	}
	if svc.UserString("u1", "lang") != "nl" || svc.String("lang") != "en" {
		t.Fatal("UserString does not read the user's own value")
	}
}

func TestAllReturnsFlatMap(t *testing.T) {
	all := newService(t).All(SystemScope)
	if all["jobs.every_minutes"] != float64(15) || all["library.write_nfo"] != true {
		t.Fatalf("all = %v", all)
	}
}

func TestNestedNestsDotNotationKeys(t *testing.T) {
	n := newService(t).Nested(SystemScope)
	if n["jobs"].(map[string]any)["every_minutes"] != float64(15) {
		t.Fatalf("jobs = %v", n["jobs"])
	}
	if n["library"].(map[string]any)["write_nfo"] != true {
		t.Fatalf("library = %v", n["library"])
	}
}

func TestNestedWhereKeepsOnlyTheAcceptedKeys(t *testing.T) {
	n := newService(t).NestedWhere(SystemScope, func(key string) bool { return strings.HasPrefix(key, "jobs.") })
	if len(n) != 1 || n["jobs"].(map[string]any)["max_tries"] != float64(3) {
		t.Fatalf("filtered = %v", n)
	}
}

func TestNestedSkipsALeafThatCollidesWithAnObject(t *testing.T) {
	svc := newService(t)
	if err := svc.Update(map[string]any{"a": 1, "a.b": 2}, SystemScope); err != nil {
		t.Fatal(err)
	}
	n := svc.Nested(SystemScope)
	if n["a"] != float64(1) {
		t.Fatalf("a = %v (sorted order: the leaf comes first, the object key is skipped)", n["a"])
	}
}

func TestUpdateExistingAndNewSettingsAndTheCacheFollows(t *testing.T) {
	svc := newService(t)
	if err := svc.Update(map[string]any{"jobs.every_minutes": 30, "custom.new_key": "hello"}, SystemScope); err != nil {
		t.Fatal(err)
	}
	if svc.Int("jobs.every_minutes", 0) != 30 || svc.String("custom.new_key") != "hello" {
		t.Fatal("update not visible")
	}
	if err := svc.Update(map[string]any{"jobs.every_minutes": 120}, SystemScope); err != nil {
		t.Fatal(err)
	}
	if svc.Int("jobs.every_minutes", 0) != 120 {
		t.Fatal("cache not refreshed")
	}
}

func TestSeedKeepsAStoredChoice(t *testing.T) {
	svc := newService(t)
	svc.Update(map[string]any{"library.write_nfo": false}, SystemScope)
	if err := svc.Seed(); err != nil {
		t.Fatal(err)
	}
	if svc.Bool("library.write_nfo", true) {
		t.Fatal("seed overwrote a stored choice")
	}
}

func TestScopesDoNotCollide(t *testing.T) {
	svc := newService(t)
	if err := svc.Update(map[string]any{"jobs.max_tries": 9}, UserScope("u1")); err != nil {
		t.Fatal(err)
	}
	if err := svc.Update(map[string]any{"jobs.max_tries": 7}, UserScope("u2")); err != nil {
		t.Fatal(err)
	}
	if svc.Int("jobs.max_tries", 0) != 3 {
		t.Fatal("a user write changed the system value")
	}
	for scope, want := range map[string]float64{UserScope("u1"): 9, UserScope("u2"): 7} {
		if got := svc.All(scope)["jobs.max_tries"]; got != want {
			t.Errorf("%s = %v, want %v", scope, got, want)
		}
	}
}

func TestSecretIsSealedAtRestMaskedInReadsAndOpenedForTheServer(t *testing.T) {
	app := newApp(t)
	svc := New(app, "test-secret", testOpts)
	svc.Seed()
	if !svc.IsSecret("service.password") || svc.IsSecret("jobs.max_tries") {
		t.Fatal("IsSecret")
	}
	if got := svc.All(SystemScope)["service.password"]; got != "" {
		t.Fatalf("unset secret reads %v, want empty", got)
	}
	if err := svc.Update(map[string]any{"service.password": "hunter2", "service.api_key": "k-123"}, SystemScope); err != nil {
		t.Fatal(err)
	}
	var raw string
	app.DB().NewQuery(`SELECT value FROM settings WHERE key = 'service.password'`).Row(&raw)
	if strings.Contains(raw, "hunter2") {
		t.Fatalf("stored in clear: %s", raw)
	}
	if got := svc.All(SystemScope)["service.password"]; got != Mask {
		t.Fatalf("read = %v, want the mask", got)
	}
	if svc.String("service.password") != "hunter2" {
		t.Fatal("the server cannot read its own secret")
	}
	if got := svc.SecretValues(); len(got) != 2 || !slices.Contains(got, "hunter2") || !slices.Contains(got, "k-123") {
		t.Fatalf("SecretValues = %v", got)
	}
	// Clearing stores an empty string, which is not sealed and reads as unset.
	svc.Update(map[string]any{"service.password": ""}, SystemScope)
	if svc.String("service.password") != "" || svc.All(SystemScope)["service.password"] != "" {
		t.Fatal("clear failed")
	}
	if got := svc.SecretValues(); len(got) != 1 {
		t.Fatalf("SecretValues after clear = %v", got)
	}
}

func TestSecretsUseTheBoxLabel(t *testing.T) {
	app := newApp(t)
	New(app, "test-secret", testOpts).Update(map[string]any{"service.password": "hunter2"}, SystemScope)
	other := testOpts
	other.Box = secretbox.New("another label")
	if got := New(app, "test-secret", other).String("service.password"); got != "" {
		t.Fatalf("another box opened the secret: %q", got)
	}
}

func TestUnreadableSecretReadsEmptyNeverAsItsCiphertext(t *testing.T) {
	app := newApp(t)
	first := New(app, "old-secret", testOpts)
	first.Seed()
	first.Update(map[string]any{"service.password": "hunter2"}, SystemScope)

	// The same data with another SECRET_KEY.
	second := New(app, "new-secret", testOpts)
	if got := second.String("service.password"); got != "" {
		t.Fatalf("read %q with the wrong key", got)
	}
	// A value written by hand in clear is not trusted either.
	app.DB().NewQuery(`UPDATE settings SET value = '"plain-text"' WHERE key = 'service.password'`).Execute()
	third := New(app, "new-secret", testOpts)
	if got := third.String("service.password"); got != "" {
		t.Fatalf("read %q for an unsealed value", got)
	}
}

func TestValidation(t *testing.T) {
	svc := newService(t)
	for _, key := range []string{"", "bad key", "has/slash", strings.Repeat("k", 200), ".dot"} {
		if err := svc.Update(map[string]any{key: 1}, SystemScope); !errors.Is(err, ErrInvalid) {
			t.Errorf("key %q: %v", key, err)
		}
	}
	if err := svc.Update(map[string]any{"big": strings.Repeat("x", 70<<10)}, SystemScope); !errors.Is(err, ErrInvalid) {
		t.Errorf("big value: %v", err)
	}
	// All or nothing.
	if err := svc.Update(map[string]any{"good.key": 1, "bad key": 2}, SystemScope); err == nil {
		t.Fatal("expected an error")
	}
	if _, ok := svc.Get("good.key", SystemScope); ok {
		t.Fatal("a rejected update stored part of itself")
	}
}

func TestOnUpdateListener(t *testing.T) {
	svc := newService(t)
	var scope string
	var keys []string
	svc.OnUpdate(func(s string, k []string) { scope, keys = s, k })
	svc.Update(map[string]any{"service.user": "a@b.c", "service.password": "x"}, SystemScope)
	if scope != SystemScope || !slices.Equal(keys, []string{"service.password", "service.user"}) {
		t.Fatalf("listener got %q %v", scope, keys)
	}
}

func TestCacheFollowsEditsMadeThroughTheCollection(t *testing.T) {
	app := newApp(t)
	svc := New(app, "k", testOpts)
	svc.Seed()
	rec, err := app.FindFirstRecordByFilter("settings", "key = 'jobs.max_tries' && scope = 'system'")
	if err != nil {
		t.Fatal(err)
	}
	if svc.Int("jobs.max_tries", 0) != 3 {
		t.Fatal("seed")
	}
	rec.Set("value", 11)
	if err := app.Save(rec); err != nil {
		t.Fatal(err)
	}
	if svc.Int("jobs.max_tries", 0) != 11 {
		t.Fatal("dashboard edit not visible")
	}
}

// --- the routes ---

// serve binds the routes on a /v1 group that signs in the user the X-Test-User header names ("admin", "owner" or
// "member"), as an app's /v1 middleware does.
func serve(t *testing.T, svc *Service, rt *Routes) (http.Handler, *tests.TestApp) {
	t.Helper()
	app := svc.app.(*tests.TestApp)
	users, _ := app.FindCollectionByNameOrId("users")
	users.Fields.Add(&core.BoolField{Name: "owner"}, &core.BoolField{Name: "admin"})
	if err := app.Save(users); err != nil {
		t.Fatal(err)
	}
	people := map[string]*core.Record{}
	for _, name := range []string{"admin", "owner", "member"} {
		u := core.NewRecord(users)
		u.SetEmail(name + "@example.com")
		u.SetPassword("a long enough password")
		u.Set("admin", name == "admin")
		u.Set("owner", name == "owner")
		if err := app.Save(u); err != nil {
			t.Fatal(err)
		}
		people[name] = u
	}
	r, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	g := r.Group("/v1")
	g.BindFunc(func(e *core.RequestEvent) error {
		e.Auth = people[e.Request.Header.Get("X-Test-User")]
		return e.Next()
	})
	rt.Svc = svc
	rt.Register(g)
	mux, err := r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return mux, app
}

func call(h http.Handler, who, method, url, body string) (int, map[string]any) {
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Test-User", who)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var out map[string]any
	json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func TestRoutesReadWriteAndMask(t *testing.T) {
	h, _ := serve(t, newService(t), &Routes{})
	if code, out := call(h, "admin", "PUT", "/v1/settings", `{"service.password":"hunter2","user.lang":"nl"}`); code != 200 || out["service"].(map[string]any)["password"] != Mask || out["user"].(map[string]any)["lang"] != "nl" {
		t.Fatalf("put all = %d %v", code, out)
	}
	if code, out := call(h, "admin", "PUT", "/v1/settings/service.api_key", `{"value":"k-1"}`); code != 200 || out["value"] != Mask {
		t.Fatalf("put one secret = %d %v", code, out)
	}
	if code, out := call(h, "member", "GET", "/v1/settings/lang", ""); code != 404 || out["error_message"] != "Setting not found: lang" {
		t.Fatalf("someone else's user key = %d %v", code, out)
	}
	if code, out := call(h, "admin", "GET", "/v1/settings/lang", ""); code != 200 || out["value"] != "nl" {
		t.Fatalf("own user key = %d %v", code, out)
	}
	if code, out := call(h, "admin", "GET", "/v1/settings/jobs", ""); code != 200 || out["value"].(map[string]any)["max_tries"] != float64(3) {
		t.Fatalf("system object = %d %v", code, out)
	}
	if code, out := call(h, "admin", "PUT", "/v1/settings", `{"bad key":1}`); code != 400 || !strings.HasPrefix(out["error_message"].(string), `key "bad key"`) {
		t.Fatalf("invalid = %d %v", code, out)
	}
	if code, out := call(h, "admin", "PUT", "/v1/settings/x", `{}`); code != 400 || out["error_message"] != `Request body must have a "value" field` {
		t.Fatalf("no value = %d %v", code, out)
	}
	for _, body := range []string{`[]`, `null`} {
		// The answer is the error alone: one JSON object, nothing written after it.
		if code, out := call(h, "admin", "PUT", "/v1/settings", body); code != 400 || out["error_message"] != "Request body must be a JSON object" {
			t.Fatalf("not an object %s = %d %v", body, code, out)
		}
	}
}

func TestRoutesAdminCheckDefaultsToUsersAdmin(t *testing.T) {
	h, _ := serve(t, newService(t), &Routes{})
	for who, want := range map[string]int{"admin": 200, "owner": 403, "member": 403} {
		if code, out := call(h, who, "PUT", "/v1/settings/jobs.max_tries", `{"value":5}`); code != want || (code == 403 && out["error_message"] != "Admin access required for system settings") {
			t.Errorf("%s put one = %d %v", who, code, out)
		}
		if code, _ := call(h, who, "PUT", "/v1/settings", `{"jobs.max_tries":5}`); code != want {
			t.Errorf("%s put all = %d", who, code)
		}
	}
	// Anyone writes their own scope.
	if code, _ := call(h, "member", "PUT", "/v1/settings/user.lang", `{"value":"nl"}`); code != 200 {
		t.Fatalf("member's own key = %d", code)
	}
	// Without MemberVisible everyone reads the whole system scope (secrets masked).
	if _, out := call(h, "member", "GET", "/v1/settings", ""); out["jobs"] == nil || out["library"] == nil {
		t.Fatalf("member read = %v", out)
	}
}

func TestRoutesIsAdminAndMemberVisible(t *testing.T) {
	rt := &Routes{
		IsAdmin:       func(u *core.Record) bool { return u.GetBool("owner") || u.GetBool("admin") },
		MemberVisible: func(key string) bool { return strings.HasPrefix(key, "library.") },
	}
	h, _ := serve(t, newService(t), rt)
	if code, _ := call(h, "owner", "PUT", "/v1/settings/jobs.max_tries", `{"value":5}`); code != 200 {
		t.Fatalf("owner put = %d", code)
	}
	if _, out := call(h, "owner", "GET", "/v1/settings", ""); out["jobs"] == nil {
		t.Fatalf("admin read = %v", out)
	}
	if _, out := call(h, "member", "GET", "/v1/settings", ""); out["jobs"] != nil || out["library"] == nil || out["user"] == nil {
		t.Fatalf("member read = %v", out)
	}
	if code, _ := call(h, "member", "GET", "/v1/settings/jobs.max_tries", ""); code != 404 {
		t.Fatalf("member read of a hidden key = %d", code)
	}
	if code, out := call(h, "member", "GET", "/v1/settings/library.write_nfo", ""); code != 200 || out["value"] != true {
		t.Fatalf("member read of a visible key = %d %v", code, out)
	}
}
