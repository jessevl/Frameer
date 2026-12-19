// @file suite_test.go
// @description Tests of managed mode, the Yard gate, the id-token check and sign-in against a temporary PocketBase app: the table cases of Drift's, Harbour's, Lighthouse's and Reel's gate and sign-in tests, at the package level. The apps keep their tests of the wired server.
package suite

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ganigeorgiev.com/pocketbase/pocketbase/apis"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/netaddr"
	"github.com/jessevl/frameer/go/suitetoken"
	"github.com/jessevl/frameer/go/suitetoken/suitetokentest"
)

const (
	testSecret = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
	testYard   = "https://box.local"
)

var testOpts = Options{ClientID: "drift", Name: "Drift", EnvPrefix: "DRIFT"}

// testKey is HMAC-SHA256 of the secret over label, worked out here so the tests don't trust suitetoken.Derive.
func testKey(label string) []byte {
	raw, _ := hex.DecodeString(testSecret)
	mac := hmac.New(sha256.New, raw)
	mac.Write([]byte(label))
	return mac.Sum(nil)
}

func pushHeader() string { return "Suite " + hex.EncodeToString(testKey("yard-suite-push-v1")) }

func newManaged(t *testing.T, o Options) *Managed {
	t.Helper()
	m := New(o, testYard, testSecret, slog.New(slog.DiscardHandler))
	if m == nil {
		t.Fatal("New returned standalone for a good secret")
	}
	return m
}

// newApp is a fresh PocketBase app whose users collection has the suite fields the apps add (yardSub, disabled).
func newApp(t *testing.T) *tests.TestApp {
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
	users.Fields.Add(&core.TextField{Name: "yardSub", Hidden: true, Max: 64}, &core.BoolField{Name: "disabled", Hidden: true})
	users.PasswordAuth.Enabled = true
	if err := app.Save(users); err != nil {
		t.Fatal(err)
	}
	return app
}

func newUser(t *testing.T, app core.App, email, sub string, disabled bool) *core.Record {
	t.Helper()
	col, _ := app.FindCollectionByNameOrId("users")
	u := core.NewRecord(col)
	u.SetEmail(email)
	u.SetPassword("a long enough password")
	u.SetVerified(true)
	u.Set("yardSub", sub)
	u.Set("disabled", disabled)
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	return u
}

// serve builds PocketBase's API router on app with bind's routes added.
func serve(t *testing.T, app core.App, bind func(r *router.Router[*core.RequestEvent])) http.Handler {
	t.Helper()
	r, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	if bind != nil {
		bind(r)
	}
	mux, err := r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return mux
}

func do(h http.Handler, method, url, body string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// --- managed mode ---

func TestNewNeedsBothVariablesAndAGoodSecret(t *testing.T) {
	cases := []struct {
		name, url, secret, warn string
	}{
		{"neither", "", "", ""},
		{"only the address", testYard, "", "DRIFT_YARD_URL and DRIFT_SUITE_SECRET must both be set to be managed by Yard; staying standalone"},
		{"only a secret", "", testSecret, "DRIFT_YARD_URL and DRIFT_SUITE_SECRET must both be set to be managed by Yard; staying standalone"},
		{"not hex", testYard, strings.Repeat("z", 64), "DRIFT_SUITE_SECRET must be 64 hex characters; staying standalone"},
		{"too short", testYard, testSecret[:62], "DRIFT_SUITE_SECRET must be 64 hex characters; staying standalone"},
	}
	for _, c := range cases {
		var buf bytes.Buffer
		if m := New(testOpts, c.url, c.secret, slog.New(slog.NewTextHandler(&buf, nil))); m != nil || m.On() {
			t.Errorf("%s: managed, want standalone", c.name)
		}
		if c.warn == "" && buf.Len() != 0 || c.warn != "" && !strings.Contains(buf.String(), c.warn) {
			t.Errorf("%s: log %q, want %q", c.name, buf.String(), c.warn)
		}
		if strings.Contains(buf.String(), testSecret[:16]) {
			t.Errorf("%s: the secret was logged", c.name)
		}
	}
	var none *Managed
	if none.On() || none.YardURL() != "" || none.PublicHost(nil, httptest.NewRequest("GET", "/", nil)) {
		t.Error("a nil *Managed is not standalone")
	}
	none.AccessChanged("u1", false) // safe on nil
	m := newManaged(t, Options{ClientID: "harbour", Name: "Harbour", EnvPrefix: "HARBOUR"})
	if !m.On() || m.YardURL() != testYard {
		t.Errorf("managed: On %v, YardURL %q", m.On(), m.YardURL())
	}
}

func TestKeysAreDerivedApart(t *testing.T) {
	m := newManaged(t, testOpts)
	keys, err := suitetoken.Derive(testSecret)
	if err != nil || m.pushKey != keys.Push || keys.Push != hex.EncodeToString(testKey("yard-suite-push-v1")) || !bytes.Equal(keys.Signin, testKey("yard-suite-signin-v1")) {
		t.Fatal("keys are not HMAC-SHA256 of the secret over their labels")
	}
	// The verifier holds the sign-in key: a token signed with it passes.
	good := goodClaims()
	if _, err := m.v.Verify(mint(good, "HS256", keys.Signin), good.Nonce); err != nil {
		t.Fatalf("a token under the sign-in key: %v", err)
	}
	for h, want := range map[string]bool{
		pushHeader(): true,
		"Suite " + hex.EncodeToString(testKey("yard-suite-signin-v1")): false,
		"Suite " + testSecret: false,
		"Bearer " + hex.EncodeToString(testKey("yard-suite-push-v1")): false,
		"Suite": false,
		"":      false,
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Authorization", h)
		if got := m.PushAuthorized(r); got != want {
			t.Errorf("PushAuthorized(%.30q) = %v, want %v", h, got, want)
		}
	}
}

func TestAccessChangedTellsOnAccess(t *testing.T) {
	m := newManaged(t, testOpts)
	m.AccessChanged("u1", true) // no OnAccess set: nothing happens
	var got []string
	m.OnAccess = func(id string, enabled bool) { got = append(got, fmt.Sprintf("%s %v", id, enabled)) }
	m.AccessChanged("u1", false)
	m.AccessChanged("u2", true)
	if strings.Join(got, ",") != "u1 false,u2 true" {
		t.Errorf("OnAccess got %v", got)
	}
}

func TestPushRouteNeedsTheKeyAnd404sStandalone(t *testing.T) {
	app := newApp(t)
	ok := func(e *core.RequestEvent) error { return e.NoContent(http.StatusNoContent) }
	managed := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
		newManaged(t, testOpts).PushRoute(r, http.MethodGet, "/api/suite/x", ok)
	})
	for h, want := range map[string]int{
		pushHeader():                        204,
		"":                                  401,
		"Suite " + strings.Repeat("a0", 32): 401,
		"Bearer not.a.session":              401,
	} {
		rec := do(managed, "GET", "/api/suite/x", "", map[string]string{"Authorization": h})
		if rec.Code != want {
			t.Errorf("%.30q: %d, want %d", h, rec.Code, want)
		}
		if want == 401 && !strings.Contains(rec.Body.String(), "Missing or invalid suite key.") {
			t.Errorf("%.30q: body %s", h, rec.Body)
		}
	}
	standalone := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
		var m *Managed
		m.PushRoute(r, http.MethodGet, "/api/suite/x", ok)
	})
	if rec := do(standalone, "GET", "/api/suite/x", "", map[string]string{"Authorization": pushHeader()}); rec.Code != 404 {
		t.Errorf("standalone: %d, want 404", rec.Code)
	}
}

// --- the gate ---

func TestParseGate(t *testing.T) {
	good, err := ParseGate([]byte(`{"publicOrigins":["https://Drift.Example.net/","https://d.example.net:8443"],"signinUrl":"https://signin.example.net","homeNets":["2001:db8:50::/64"]}`))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(good.PublicOrigins, " ") != "https://drift.example.net https://d.example.net:8443" || good.SigninURL != "https://signin.example.net" || strings.Join(good.HomeNets, " ") != "2001:db8:50::/64" {
		t.Errorf("ParseGate = %+v", good)
	}
	empty, err := ParseGate([]byte(`{"publicOrigins":[],"signinUrl":""}`))
	if err != nil || empty.PublicOrigins == nil || len(empty.PublicOrigins) != 0 || empty.HomeNets == nil || empty.SigninURL != "" {
		t.Errorf("empty = %+v, %v", empty, err)
	}
	for _, bad := range []string{
		`{"publicOrigins":["http://drift.example.net"]}`, `{"publicOrigins":"x"}`, `{"publicOrigins":["https://d.example.net/path"]}`,
		`{"publicOrigins":["https://d.example.net/?q=1"]}`, `{"publicOrigins":["https://d.example.net/#f"]}`, `{"publicOrigins":["https://u:p@d.example.net"]}`,
		`{"publicOrigins":["https://"]}`, `{"publicOrigins":["https://:443"]}`,
		`{"publicOrigins":[],"signinUrl":"nonsense"}`, `{"publicOrigins":[],"signinUrl":"http://s.example.net"}`,
		`{"publicOrigins":[],"other":1}`, `[]`, `not json`,
		`{"publicOrigins":[` + strings.Repeat(`"https://a.example.net",`, 16) + `"https://a.example.net"]}`,
	} {
		if _, err := ParseGate([]byte(bad)); !errors.Is(err, errGate) {
			t.Errorf("%.70s: %v, want errGate", bad, err)
		}
	}
	for _, bad := range []string{
		`{"homeNets":["2001:db8::/32"]}`, `{"homeNets":["2001:db8:50::5/128"]}`, `{"homeNets":["2001:db8:50::1/64"]}`,
		`{"homeNets":["fd12:3456:789a::/48"]}`, `{"homeNets":["192.168.1.0/24"]}`, `{"homeNets":["10.0.0.0/8"]}`, `{"homeNets":["nonsense"]}`,
		`{"homeNets":["` + strings.Repeat(`2001:db8:50::/64","`, 16) + `2001:db8:50::/64"]}`,
	} {
		if _, err := ParseGate([]byte(bad)); !errors.Is(err, errHomeNets) {
			t.Errorf("%.70s: %v, want errHomeNets", bad, err)
		}
	}
	if _, err := ParseGate([]byte(`{"homeNets":"2001:db8:50::/64"}`)); err == nil {
		t.Error("homeNets as a string was accepted")
	}
}

func TestRequestHostAndIsPublicHost(t *testing.T) {
	g := Gate{PublicOrigins: []string{"https://drift.example.net", "https://alt.example.net:8443"}}
	cases := []struct {
		url, xfh, remote string
		host             string
		public           bool
	}{
		{"https://drift.example.net/api/suite/info", "", "", "drift.example.net", true},
		{"https://Drift.Example.Net:443/api/suite/info", "", "", "drift.example.net", true},
		{"https://drift.example.net./", "", "", "drift.example.net", true},
		{"https://alt.example.net:8443/", "", "", "alt.example.net:8443", true},
		{"https://alt.example.net/", "", "", "alt.example.net", false},
		{"http://192.168.1.5:8080/", "", "", "192.168.1.5:8080", false},
		{"http://127.0.0.1:8090/", "drift.example.net", "127.0.0.1:5000", "drift.example.net", true},
		{"http://127.0.0.1:8090/", "drift.example.net, proxy.local", "[::1]:5000", "drift.example.net", true},
		{"http://127.0.0.1:8090/", "drift.example.net", "198.51.100.2:5000", "127.0.0.1:8090", false},
		{"http://127.0.0.1:8090/", "drift.example.net", "not an address", "127.0.0.1:8090", false},
	}
	for _, c := range cases {
		r := httptest.NewRequest("GET", c.url, nil)
		if c.xfh != "" {
			r.Header.Set("X-Forwarded-Host", c.xfh)
		}
		if c.remote != "" {
			r.RemoteAddr = c.remote
		}
		if got := RequestHost(r); got != c.host {
			t.Errorf("%s (xfh %q from %q): host %q, want %q", c.url, c.xfh, c.remote, got, c.host)
		}
		if got := g.IsPublicHost(r); got != c.public {
			t.Errorf("%s (xfh %q from %q): public %v, want %v", c.url, c.xfh, c.remote, got, c.public)
		}
	}
}

func TestGateIsStoredLoadedAndCleared(t *testing.T) {
	app := newApp(t)
	t.Cleanup(func() { netaddr.SetHomeNets(nil) })
	if g := LoadGate(app); g.PublicOrigins == nil || g.HomeNets == nil || g.SigninURL != "" {
		t.Fatalf("nothing stored: %+v", g)
	}
	in := Gate{PublicOrigins: []string{"https://drift.example.net"}, SigninURL: "https://signin.example.net", HomeNets: []string{"2001:db8:50::/64"}}
	if err := SaveGate(app, in); err != nil {
		t.Fatal(err)
	}
	if !netaddr.IsPrivate("2001:db8:50::5") {
		t.Error("SaveGate did not apply the home prefixes")
	}
	if g := LoadGate(app); g.SigninURL != in.SigninURL || len(g.PublicOrigins) != 1 || len(g.HomeNets) != 1 {
		t.Errorf("LoadGate = %+v", g)
	}
	netaddr.SetHomeNets(nil)
	ApplyHomeNets(app)
	if !netaddr.IsPrivate("2001:db8:50::5") {
		t.Error("ApplyHomeNets did not load the stored prefixes")
	}
	if err := SaveGate(app, Gate{}); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := app.DB().NewQuery("SELECT COUNT(*) FROM _params WHERE id = 'suite_gate'").Row(&n); err != nil || n != 0 {
		t.Errorf("an empty gate left %d rows (%v)", n, err)
	}
	if netaddr.IsPrivate("2001:db8:50::5") {
		t.Error("clearing kept the home prefixes")
	}
}

func TestConfigHandlers(t *testing.T) {
	app := newApp(t)
	t.Cleanup(func() { netaddr.SetHomeNets(nil) })
	h := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
		r.GET("/api/suite/config", HandleConfigGet)
		r.PUT("/api/suite/config", HandleConfigPut)
	})
	if rec := do(h, "PUT", "/api/suite/config", `{"publicOrigins":["http://x.example.net"]}`, nil); rec.Code != 400 || !strings.Contains(rec.Body.String(), "must be a list of https origins") {
		t.Errorf("bad PUT: %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/config", strings.Repeat("x", 9<<10), nil); rec.Code != 400 || !strings.Contains(rec.Body.String(), "Send {publicOrigins, signinUrl, homeNets} as JSON.") {
		t.Errorf("oversized PUT: %d %s", rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", "/api/suite/config", `{"publicOrigins":["https://drift.example.net"],"signinUrl":"https://signin.example.net"}`, nil); rec.Code != 204 {
		t.Fatalf("PUT: %d %s", rec.Code, rec.Body)
	}
	var got Gate
	if err := json.Unmarshal(do(h, "GET", "/api/suite/config", "", nil).Body.Bytes(), &got); err != nil || got.SigninURL != "https://signin.example.net" || len(got.PublicOrigins) != 1 || got.HomeNets == nil {
		t.Errorf("GET = %+v, %v", got, err)
	}
}

func TestPublicHostNeedsManagedMode(t *testing.T) {
	app := newApp(t)
	if err := SaveGate(app, Gate{PublicOrigins: []string{"https://drift.example.net"}}); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("GET", "https://drift.example.net/_/", nil)
	if !newManaged(t, testOpts).PublicHost(app, r) {
		t.Error("managed: not public")
	}
	var standalone *Managed
	if standalone.PublicHost(app, r) {
		t.Error("standalone: public")
	}
}

// --- the id token ---

var jtiCounter int

func goodClaims() suitetoken.Claims {
	jtiCounter++
	now := time.Now().Unix()
	return suitetoken.Claims{Iss: testYard, Aud: "drift", Sub: "sanne1", Iat: now, Exp: now + 120, Nonce: "n-1", Jti: fmt.Sprintf("jti-%d", jtiCounter), Name: "Sanne", Email: "sanne@example.com", Role: "member"}
}

// mint signs c under key with any alg in the header, with none of Sign's checks (the negative cases need that).
func mint(c any, alg string, key []byte) string {
	tok, err := suitetokentest.SignWithHeader(map[string]string{"alg": alg, "typ": "JWT"}, c, key)
	if err != nil {
		panic(err)
	}
	return tok
}

func TestVerifyAcceptsAGoodTokenAndRefusesEveryBadOne(t *testing.T) {
	m := newManaged(t, testOpts)
	signKey, pushKey := testKey("yard-suite-signin-v1"), testKey("yard-suite-push-v1")
	good := goodClaims()
	c, err := m.v.Verify(mint(good, "HS256", signKey), good.Nonce)
	if err != nil || c.Sub != "sanne1" || c.Name != "Sanne" || c.Email != "sanne@example.com" || c.Role != "member" {
		t.Fatalf("good token: %+v, %v", c, err)
	}
	if _, err := m.v.Verify(mint(good, "HS256", signKey), good.Nonce); !errors.Is(err, suitetoken.ErrRejected) {
		t.Errorf("replayed jti: %v, want ErrRejected", err)
	}
	with := func(edit func(*suitetoken.Claims)) string {
		c := goodClaims()
		edit(&c)
		return mint(c, "HS256", signKey)
	}
	now := time.Now().Unix()
	for name, tok := range map[string]string{
		"alg none":     mint(goodClaims(), "none", nil),
		"alg HS384":    mint(goodClaims(), "HS384", signKey),
		"alg RS256":    mint(goodClaims(), "RS256", signKey),
		"wrong aud":    with(func(c *suitetoken.Claims) { c.Aud = "harbour" }),
		"wrong iss":    with(func(c *suitetoken.Claims) { c.Iss = "https://evil.example" }),
		"expired":      with(func(c *suitetoken.Claims) { c.Exp = now - 5 }),
		"expires now":  with(func(c *suitetoken.Claims) { c.Exp = now }),
		"iat ahead":    with(func(c *suitetoken.Claims) { c.Iat = now + 15*60; c.Exp = now + 20*60 }),
		"wrong nonce":  with(func(c *suitetoken.Claims) { c.Nonce = "other" }),
		"no nonce":     with(func(c *suitetoken.Claims) { c.Nonce = "" }),
		"wrong key":    mint(goodClaims(), "HS256", []byte("0123456789abcdef0123456789abcdef")),
		"the push key": mint(goodClaims(), "HS256", pushKey),
		"the secret":   mint(goodClaims(), "HS256", []byte(testSecret)),
		"no jti":       with(func(c *suitetoken.Claims) { c.Jti = "" }),
		"no sub":       with(func(c *suitetoken.Claims) { c.Sub = "" }),
		// The stricter rules of suitetoken.
		"no iat":          with(func(c *suitetoken.Claims) { c.Iat = 0 }),
		"exp 30 min out":  with(func(c *suitetoken.Claims) { c.Exp = now + 30*60 }),
		"exp past window": with(func(c *suitetoken.Claims) { c.Iat = now + 4*60; c.Exp = now + 11*60 }),
		"bad sub":         with(func(c *suitetoken.Claims) { c.Sub = "sanne/1" }),
		"bad header json": base64.RawURLEncoding.EncodeToString([]byte("{")) + ".e30.e30",
	} {
		nonce := "n-1"
		if name == "no nonce" {
			nonce = ""
		}
		if _, err := m.v.Verify(tok, nonce); !errors.Is(err, suitetoken.ErrRejected) {
			t.Errorf("%s: %v, want ErrRejected", name, err)
		}
	}
	for name, tok := range map[string]string{
		"garbage": "not.a.jwt!", "one part": "abc", "empty": "", "four parts": "a.b.c.d",
		"bad claims": mint(map[string]any{"iss": testYard, "aud": "drift", "exp": "soon"}, "HS256", signKey),
		"padded":     mint(goodClaims(), "HS256", signKey) + "=",
		"too long":   "a." + strings.Repeat("b", 8192) + ".c",
	} {
		if _, err := m.v.Verify(tok, "n-1"); !errors.Is(err, suitetoken.ErrMalformed) {
			t.Errorf("%s: %v, want ErrMalformed", name, err)
		}
	}
	if _, err := m.v.Verify(with(func(c *suitetoken.Claims) { c.Iat = now + 60 }), "n-1"); err != nil {
		t.Errorf("iat 1 minute ahead: %v", err)
	}
	// The aud is the app's own client id.
	reel := newManaged(t, Options{ClientID: "reel", Name: "Reel", EnvPrefix: "REEL"})
	if _, err := reel.v.Verify(mint(goodClaims(), "HS256", signKey), "n-1"); !errors.Is(err, suitetoken.ErrRejected) {
		t.Error("Reel accepted a token for Drift")
	}
	if _, err := reel.v.Verify(with(func(c *suitetoken.Claims) { c.Aud = "reel" }), "n-1"); err != nil {
		t.Errorf("Reel refused its own token: %v", err)
	}
}

// --- sign-in and hooks ---

func signinBody(tok, nonce string) string {
	b, _ := json.Marshal(map[string]string{"idToken": tok, "nonce": nonce})
	return string(b)
}

func TestSignIn(t *testing.T) {
	app := newApp(t)
	m := newManaged(t, testOpts)
	key := testKey("yard-suite-signin-v1")
	var upsertErr error
	find := func(app core.App, sub string) (*core.Record, error) {
		u, err := app.FindFirstRecordByData("users", "yardSub", sub)
		if err != nil {
			return nil, nil
		}
		return u, nil
	}
	upsert := func(app core.App, c *Claims) (*core.Record, error) {
		if upsertErr != nil {
			return nil, upsertErr
		}
		if u, _ := find(app, c.Sub); u != nil {
			return u, nil
		}
		return newUser(t, app, c.Email, c.Sub, false), nil
	}
	h := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
		r.POST("/api/suite/signin", m.SignIn(find, upsert))
		r.POST("/standalone/signin", (*Managed)(nil).SignIn(find, upsert))
	})

	good := goodClaims()
	rec := do(h, "POST", "/api/suite/signin?fields=token,record.email", signinBody(mint(good, "HS256", key), good.Nonce), nil)
	var out struct {
		Token  string         `json:"token"`
		Record map[string]any `json:"record"`
	}
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &out) != nil || out.Token == "" || out.Record["email"] != "sanne@example.com" {
		t.Fatalf("good token: %d %s", rec.Code, rec.Body)
	}
	for name, c := range map[string]struct {
		body string
		code int
		text string
	}{
		"bad token":  {signinBody(mint(goodClaims(), "HS256", []byte("other key 0123456789abcdef012345")), "n-1"), 401, "This sign-in link is not valid. Try again."},
		"malformed":  {signinBody("not.a.jwt!", "n-1"), 400, "The sign-in token is malformed."},
		"no iat":     {signinBody(mint(func() suitetoken.Claims { c := goodClaims(); c.Iat = 0; return c }(), "HS256", key), "n-1"), 401, "This sign-in link is not valid. Try again."},
		"exp ahead":  {signinBody(mint(func() suitetoken.Claims { c := goodClaims(); c.Exp += 30 * 60; return c }(), "HS256", key), "n-1"), 401, "This sign-in link is not valid. Try again."},
		"bad sub":    {signinBody(mint(func() suitetoken.Claims { c := goodClaims(); c.Sub = "sanne/1"; return c }(), "HS256", key), "n-1"), 401, "This sign-in link is not valid. Try again."},
		"no token":   {`{"nonce":"n-1"}`, 400, "Send {idToken, nonce} as JSON."},
		"not json":   {`nope`, 400, "Send {idToken, nonce} as JSON."},
		"oversized":  {`{"idToken":"` + strings.Repeat("a", 17<<10) + `"}`, 400, "Send {idToken, nonce} as JSON."},
		"standalone": {signinBody(mint(goodClaims(), "HS256", key), "n-1"), 404, ""},
	} {
		url := "/api/suite/signin"
		if name == "standalone" {
			url = "/standalone/signin"
		}
		if rec := do(h, "POST", url, c.body, nil); rec.Code != c.code || !strings.Contains(rec.Body.String(), c.text) {
			t.Errorf("%s: %d %s, want %d %q", name, rec.Code, rec.Body, c.code, c.text)
		}
	}

	upsertErr = router.NewApiError(http.StatusConflict, "Drift already has an owner linked to another person.", nil)
	other := goodClaims()
	other.Sub = "other1"
	if rec := do(h, "POST", "/api/suite/signin", signinBody(mint(other, "HS256", key), other.Nonce), nil); rec.Code != 409 || !strings.Contains(rec.Body.String(), "already has an owner") {
		t.Errorf("an API error from upsert: %d %s, want it as is", rec.Code, rec.Body)
	}
	upsertErr = errors.New("disk full")
	other = goodClaims()
	other.Sub = "other1"
	if rec := do(h, "POST", "/api/suite/signin", signinBody(mint(other, "HS256", key), other.Nonce), nil); rec.Code != 500 || strings.Contains(rec.Body.String(), "disk full") {
		t.Errorf("another upsert error: %d %s, want a bare 500", rec.Code, rec.Body)
	}
	upsertErr = nil

	u, _ := find(app, "sanne1")
	u.Set("disabled", true)
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	again := goodClaims()
	if rec := do(h, "POST", "/api/suite/signin", signinBody(mint(again, "HS256", key), again.Nonce), nil); rec.Code != 403 || !strings.Contains(rec.Body.String(), "You don't have access to Drift. Ask your Yard admin.") {
		t.Errorf("disabled: %d %s", rec.Code, rec.Body)
	}
	if u, _ := find(app, "sanne1"); !u.GetBool("disabled") {
		t.Error("a sign-in attempt re-enabled a disabled person")
	}
}

func TestRegisterHooks(t *testing.T) {
	for _, everyAuth := range []bool{false, true} {
		t.Run(fmt.Sprint("everyAuth=", everyAuth), func(t *testing.T) {
			app := newApp(t)
			o := Options{ClientID: "harbour", Name: "Harbour", EnvPrefix: "HARBOUR", RefuseDisabledOnEveryAuth: everyAuth}
			m := newManaged(t, o)
			m.RegisterHooks(app)
			// A disabled record handed to the session response: refused before a session exists only on every auth.
			h := serve(t, app, func(r *router.Router[*core.RequestEvent]) {
				r.POST("/api/suite/signin", m.SignIn(
					func(core.App, string) (*core.Record, error) { return nil, nil },
					func(app core.App, c *Claims) (*core.Record, error) {
						return app.FindFirstRecordByData("users", "yardSub", c.Sub)
					},
				))
			})
			active := newUser(t, app, "active@example.com", "a1", false)
			disabled := newUser(t, app, "off@example.com", "sanne1", true)

			pw := do(h, "POST", "/api/collections/users/auth-with-password", `{"identity":"active@example.com","password":"a long enough password"}`, nil)
			if pw.Code != 403 || !strings.Contains(pw.Body.String(), "Sign in with Yard.") {
				t.Errorf("password sign-in: %d %s", pw.Code, pw.Body)
			}
			refresh := func(u *core.Record) *httptest.ResponseRecorder {
				tok, err := u.NewAuthToken()
				if err != nil {
					t.Fatal(err)
				}
				return do(h, "POST", "/api/collections/users/auth-refresh", "", map[string]string{"Authorization": tok})
			}
			if rec := refresh(active); rec.Code != 200 {
				t.Errorf("refresh of an active account: %d %s", rec.Code, rec.Body)
			}
			if rec := refresh(disabled); rec.Code != 403 || !strings.Contains(rec.Body.String(), "You don't have access to Harbour. Ask your Yard admin.") {
				t.Errorf("refresh of a disabled account: %d %s", rec.Code, rec.Body)
			}
			c := goodClaims()
			c.Aud = "harbour"
			rec := do(h, "POST", "/api/suite/signin", signinBody(mint(c, "HS256", testKey("yard-suite-signin-v1")), c.Nonce), nil)
			want := 200
			if everyAuth {
				want = 403
			}
			if rec.Code != want {
				t.Errorf("session response for a disabled record: %d %s, want %d", rec.Code, rec.Body, want)
			}
		})
	}
	// Standalone nothing is bound: password sign-in works.
	app := newApp(t)
	(*Managed)(nil).RegisterHooks(app)
	newUser(t, app, "owner@example.com", "", false)
	h := serve(t, app, nil)
	if rec := do(h, "POST", "/api/collections/users/auth-with-password", `{"identity":"owner@example.com","password":"a long enough password"}`, nil); rec.Code != 200 {
		t.Errorf("standalone password sign-in: %d %s", rec.Code, rec.Body)
	}
}
