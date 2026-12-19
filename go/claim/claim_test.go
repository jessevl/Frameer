// @file claim_test.go
// @description Tests the claim kit: both guard designs (one count for the server, which the right token resets; per
// client with Retry-After) and the setup secret's expiry; the flow's two answer orders, its texts, NoStore, After and
// the password size; Spend's one-time use; and Lighthouse's and Reel's whole claim on the one-row table (link,
// refresh, 409s, show, accept once, managed, dead links as failed sign-ins, the link budget, AfterCreate).
package claim

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/ratelimit"
	"github.com/jessevl/frameer/go/testkit"
)

var harness = &testkit.Harness{Name: "frameer-claim", RemoteAddr: "192.168.1.10:40000"}

const token = "5e1f0f8b3a6c4d2e9a7b1c0d8e6f4a2b3c5d7e9f1a0b2c4d6e8f0a1b3c5d7e9f"

// app is a bare test app: RealIP reads the app's settings.
var app core.App

func TestMain(m *testing.M) {
	a, err := tests.NewTestApp()
	if err != nil {
		panic(err)
	}
	app = a
	code := m.Run()
	a.Cleanup()
	os.Exit(code)
}

func event(tok, addr string) (*core.RequestEvent, *httptest.ResponseRecorder) {
	rec := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/setup/claim", nil)
	r.RemoteAddr = addr
	if tok != "" {
		r.Header.Set(TokenHeader, tok)
	}
	e := &core.RequestEvent{App: app}
	e.Request, e.Response = r, rec
	return e, rec
}

func status(err error) int {
	var apiErr *router.ApiError
	if errors.As(err, &apiErr) {
		return apiErr.Status
	}
	return 0
}

func TestGuardBlocksAfterFiveWrongTokensAndReleasesAfterAMinute(t *testing.T) {
	g := NewGuard(token, GuardOptions{WrongText: WrongTokenText})
	now := time.Now()
	g.now = func() time.Time { return now }
	check := func(tok string) error { e, _ := event(tok, "1.1.1.1:1"); return g.Check(e) }
	if err := check(token); err != nil {
		t.Fatalf("right token: %v", err)
	}
	for i := 0; i < 5; i++ {
		if err := check("x"); err == nil || err.Error() != WrongTokenText {
			t.Fatalf("wrong token: %v", err)
		}
	}
	e, rec := event(token, "2.2.2.2:1")
	if err := g.Check(e); status(err) != http.StatusTooManyRequests || err.Error() != "Too many wrong tokens. Try again in a minute." {
		t.Fatalf("one count serves the whole server, the right token too: %v", err)
	}
	if rec.Header().Get("Retry-After") != "" {
		t.Fatal("one count for the server sends no Retry-After")
	}
	now = now.Add(61 * time.Second)
	if err := check(token); err != nil {
		t.Fatalf("guard still blocked after a minute: %v", err)
	}
}

func TestGuardWithOneCountResetsOnTheRightToken(t *testing.T) {
	g := NewGuard(token, GuardOptions{WrongText: WrongTokenText})
	check := func(tok string) error { e, _ := event(tok, "1.1.1.1:1"); return g.Check(e) }
	for i := 0; i < 4; i++ {
		_ = check("x")
	}
	if err := check(token); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 4; i++ {
		_ = check("x")
	}
	if err := check(token); err != nil {
		t.Fatalf("the right token reset the count, so eight wrong ones in all did not block: %v", err)
	}
}

func TestNoTokenMeansNoGuard(t *testing.T) {
	if NewGuard("", GuardOptions{}) != nil {
		t.Fatal("an empty token must leave the claim off")
	}
}

func TestGuardPerClient(t *testing.T) {
	g := NewGuard(token, GuardOptions{WrongText: WrongTokenTextShort, PerClient: true})
	for i := 0; i < WrongTokensMax; i++ {
		e, _ := event("x", "1.1.1.1:1")
		if err := g.Check(e); status(err) != http.StatusUnauthorized || err.Error() != WrongTokenTextShort {
			t.Fatalf("wrong token %d: %v", i, err)
		}
	}
	e, rec := event(token, "1.1.1.1:1")
	if err := g.Check(e); status(err) != http.StatusTooManyRequests {
		t.Fatalf("the client is blocked, the right token too: %v", err)
	}
	if ra := rec.Header().Get("Retry-After"); ra == "" || ra == "0" {
		t.Fatalf("Retry-After %q", ra)
	}
	if e, _ := event(token, "2.2.2.2:1"); g.Check(e) != nil {
		t.Fatal("another client is not blocked")
	}
	if e, _ := event(token, "1.1.1.1:1"); status(g.Match(e)) != 0 {
		t.Fatal("Match alone does not look at the block")
	}
}

func TestGuardExpiry(t *testing.T) {
	for _, perClient := range []bool{false, true} {
		g := NewGuard("secret", GuardOptions{WrongText: WrongTokenText, PerClient: perClient, Expires: time.Now().Add(-time.Second), ExpiredText: "The setup secret has expired."})
		for i := 0; i < WrongTokensMax+1; i++ {
			e, _ := event("x", "1.1.1.1:1")
			if err := g.Check(e); status(err) != http.StatusUnauthorized || err.Error() != "The setup secret has expired." {
				t.Fatalf("per client %v, call %d: %v", perClient, i, err)
			}
		}
		e, _ := event("x", "1.1.1.1:1")
		if g.Blocked(e) != nil {
			t.Fatalf("per client %v: an expired secret does not count towards the block", perClient)
		}
	}
}

// stubFlow is a flow whose hooks a test sets: ready and spent switches, and the password Open saw.
type stubFlow struct {
	ready, spent bool
	password     string
	afters       int
}

func (s *stubFlow) flow(o Flow) *Flow {
	o.Ready = func(core.App) error {
		if !s.ready {
			return router.NewApiError(http.StatusServiceUnavailable, "Not ready.", nil)
		}
		return nil
	}
	o.Spent = func(core.App) (bool, error) { return s.spent, nil }
	o.SpentError = func() error { return router.NewApiError(http.StatusConflict, "Spent.", nil) }
	o.Read = func(e *core.RequestEvent) (Input, string, error) {
		var in Input
		if err := json.NewDecoder(e.Request.Body).Decode(&in); err != nil {
			return in, "", router.NewBadRequestError("Bad body.", nil)
		}
		return in, strings.TrimRight(in.PublicURL, "/"), nil
	}
	o.Open = func(tx core.App, in Input, password, secret string, now, expires time.Time) error {
		s.password = password
		if expires.Sub(now) != Lifetime || secret == "" {
			return errors.New("bad link")
		}
		return nil
	}
	o.After = func(core.App) { s.afters++ }
	return &o
}

func serve(t *testing.T, f *Flow) *testkit.Server {
	return harness.NewServer(t, func(app *tests.TestApp) {
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			se.Router.POST("/api/setup/claim", f.Claim)
			return se.Next()
		})
	})
}

func claimReq(tok, body string) testkit.Request {
	return testkit.Request{Method: http.MethodPost, URL: "/api/setup/claim", Body: body, Headers: map[string]string{TokenHeader: tok}}
}

const body = `{"household":{"name":"Home","timeZone":"Europe/Amsterdam"},"admin":{"name":"Ann","email":"ann@example.com"},"publicUrl":"https://h.example/"}`

func TestFlowAnswerOrders(t *testing.T) {
	cases := []struct {
		name         string
		readyFirst   bool
		ready, spent bool
		tok          string
		want         int
	}{
		{"not ready, wrong token: token first", false, false, false, "x", 401},
		{"not ready, wrong token: ready first", true, false, false, "x", 503},
		{"not ready, spent: spent before ready", false, false, true, token, 409},
		{"not ready, spent: ready first", true, false, true, token, 503},
		{"spent", false, true, true, token, 409},
		{"no token", true, true, false, "", 401},
	}
	for _, c := range cases {
		s := &stubFlow{ready: c.ready, spent: c.spent}
		f := s.flow(Flow{Guard: NewGuard(token, GuardOptions{WrongText: WrongTokenText, PerClient: c.readyFirst}), ReadyFirst: c.readyFirst, PasswordBytes: 24})
		if rec := serve(t, f).Do(claimReq(c.tok, body)); rec.Code != c.want {
			t.Errorf("%s: %d %s", c.name, rec.Code, rec.Body)
		}
	}
	s := &stubFlow{ready: true}
	if rec := serve(t, s.flow(Flow{Guard: NewGuard(token, GuardOptions{}), PasswordBytes: 24})).Do(claimReq(token, "{")); rec.Code != 400 {
		t.Errorf("bad body: %d", rec.Code)
	}
}

func TestFlowWithoutTokenIs404WithTheAppsText(t *testing.T) {
	for _, text := range []string{"", "Not found."} {
		s := &stubFlow{ready: true}
		rec := serve(t, s.flow(Flow{NotFoundText: text})).Do(claimReq(token, body))
		if rec.Code != 404 || (text != "" && !strings.Contains(rec.Body.String(), text)) {
			t.Fatalf("%q: %d %s", text, rec.Code, rec.Body)
		}
	}
}

func TestFlowAnswersTheLink(t *testing.T) {
	for _, c := range []struct {
		bytes   int
		noStore bool
	}{{24, false}, {32, true}} {
		s := &stubFlow{ready: true}
		rec := serve(t, s.flow(Flow{Guard: NewGuard(token, GuardOptions{}), PasswordBytes: c.bytes, NoStore: c.noStore})).Do(claimReq(token, body))
		if rec.Code != 200 {
			t.Fatalf("%d %s", rec.Code, rec.Body)
		}
		var out struct{ URL, ExpiresAt string }
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		exp, err := time.Parse(time.RFC3339, out.ExpiresAt)
		if !strings.HasPrefix(out.URL, "https://h.example/claim/") || len(strings.TrimPrefix(out.URL, "https://h.example/claim/")) != 43 || err != nil || time.Until(exp) < 59*time.Minute {
			t.Fatalf("answer %+v", out)
		}
		if len(s.password) != (c.bytes*8+5)/6 {
			t.Fatalf("password of %d bytes is %d characters", c.bytes, len(s.password))
		}
		if s.afters != 1 {
			t.Fatal("After did not run")
		}
		if got := rec.Header().Get("Cache-Control") == "no-store"; got != c.noStore {
			t.Fatalf("no-store %v, want %v", got, c.noStore)
		}
	}
}

func TestFlowSpentInsideTheTransaction(t *testing.T) {
	s := &stubFlow{ready: true}
	f := s.flow(Flow{Guard: NewGuard(token, GuardOptions{}), PasswordBytes: 24})
	calls := 0
	f.Spent = func(core.App) (bool, error) { calls++; return calls > 1, nil } // spent by a request in between
	if rec := serve(t, f).Do(claimReq(token, body)); rec.Code != 409 || s.password != "" || s.afters != 0 {
		t.Fatalf("%d, open ran: %v", rec.Code, s.password != "")
	}
	f.Spent = func(core.App) (bool, error) { return false, errors.New("disk") }
	if rec := serve(t, f).Do(claimReq(token, body)); rec.Code != 500 || strings.Contains(rec.Body.String(), "disk") {
		t.Fatalf("a failed lookup is a 500 that does not show the error: %d %s", rec.Code, rec.Body)
	}
}

func TestSpendIsOneTimeUse(t *testing.T) {
	app := harness.NewApp(t)
	if _, err := app.DB().NewQuery(`CREATE TABLE links (hash TEXT, usedAt INTEGER NOT NULL DEFAULT 0)`).Execute(); err != nil {
		t.Fatal(err)
	}
	if _, err := app.DB().NewQuery(`INSERT INTO links (hash) VALUES ({:h})`).Bind(dbx.Params{"h": HashSecret("s")}).Execute(); err != nil {
		t.Fatal(err)
	}
	q := `UPDATE links SET usedAt = {:t} WHERE hash = {:h} AND usedAt = 0`
	p := dbx.Params{"t": 1, "h": HashSecret("s")}
	if err := Spend(app, q, p); err != nil {
		t.Fatal(err)
	}
	if err := Spend(app, q, p); !errors.Is(err, ErrDead) || err.Error() != "This link is not valid any more." {
		t.Fatalf("second use: %v", err)
	}
	if err := Spend(app, `UPDATE nothing SET x = 1`, nil); err == nil || errors.Is(err, ErrDead) {
		t.Fatalf("a database error is returned as it is: %v", err)
	}
	if !TableReady(app, "links") || TableReady(app, "missing") {
		t.Fatal("TableReady")
	}
}

// singleServer is an app with Lighthouse's setup_claims table and an admin flag on users.
func singleServer(t *testing.T, o SingleOptions) *testkit.Server {
	return harness.NewServer(t, func(app *tests.TestApp) {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			t.Fatal(err)
		}
		users.Fields.Add(&core.BoolField{Name: "admin"})
		if err := app.Save(users); err != nil {
			t.Fatal(err)
		}
		if _, err := app.DB().NewQuery(`CREATE TABLE setup_claims (
			id INTEGER PRIMARY KEY CHECK (id = 1), token_hash TEXT NOT NULL UNIQUE,
			user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, person_name TEXT NOT NULL,
			person_email TEXT NOT NULL, household_name TEXT NOT NULL, time_zone TEXT NOT NULL,
			expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL)`).Execute(); err != nil {
			t.Fatal(err)
		}
		s := NewSingle(o)
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			s.RegisterRoutes(se.Router)
			return se.Next()
		})
	})
}

func singleOptions(managed bool, folders *[]string) SingleOptions {
	return SingleOptions{
		Token: token, Managed: managed, Failures: ratelimit.NewAuthFailures(),
		AfterCreate: func(tx core.App, userID string) error {
			*folders = append(*folders, userID)
			return nil
		},
		ValidPassword: func(p string) bool { return len(p) >= 8 && len(p) <= 72 },
		SetPassword:   func(u *core.Record, p string) { u.SetPassword(p) },
	}
}

func secretOf(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var out struct{ URL string }
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &out) != nil {
		t.Fatalf("claim: %d %s", rec.Code, rec.Body)
	}
	return out.URL[strings.LastIndex(out.URL, "/")+1:]
}

func TestSingleClaimShowAcceptOnce(t *testing.T) {
	var folders []string
	s := singleServer(t, singleOptions(false, &folders))
	if rec := s.Do(claimReq("", body)); rec.Code != 401 || !strings.Contains(rec.Body.String(), WrongTokenTextShort) {
		t.Fatalf("no token: %d %s", rec.Code, rec.Body)
	}
	rec := s.Do(claimReq(token, body))
	first := secretOf(t, rec)
	if rec.Header().Get("Cache-Control") != "no-store" || len(folders) != 1 {
		t.Fatalf("no-store %q, AfterCreate %d", rec.Header().Get("Cache-Control"), len(folders))
	}
	second := secretOf(t, s.Do(claimReq(token, body)))
	if first == second || len(folders) != 1 {
		t.Fatal("a repeat refreshes the link and makes no second owner")
	}
	if rec := s.Get("/api/claim/"+first, ""); rec.Code != 404 {
		t.Fatalf("the old link: %d", rec.Code)
	}
	other := strings.Replace(body, "Ann", "Bob", 1)
	if rec := s.Do(claimReq(token, other)); rec.Code != 409 || !strings.Contains(rec.Body.String(), "Already being claimed with other details.") {
		t.Fatalf("other details: %d %s", rec.Code, rec.Body)
	}
	rec = s.Get("/api/claim/"+second, "")
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"email":"ann@example.com"`) || !strings.Contains(rec.Body.String(), `"managed":false`) {
		t.Fatalf("show: %d %s", rec.Code, rec.Body)
	}
	accept := testkit.Request{Method: http.MethodPost, URL: "/api/claim/" + second + "/accept", Body: `{"password":"short"}`}
	if rec := s.Do(accept); rec.Code != 400 || !strings.Contains(rec.Body.String(), "8 characters to 72 bytes.") {
		t.Fatalf("short password: %d %s", rec.Code, rec.Body)
	}
	accept.Body = `{"password":"a good password"}`
	rec = s.Do(accept)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"username":"ann@example.com"`) || !strings.Contains(rec.Body.String(), `"token":"`) {
		t.Fatalf("accept: %d %s", rec.Code, rec.Body)
	}
	user, err := s.App.FindAuthRecordByEmail("users", "ann@example.com")
	if err != nil || !user.ValidatePassword("a good password") || !user.GetBool("admin") {
		t.Fatalf("owner: %v", err)
	}
	if rec := s.Do(accept); rec.Code != 404 {
		t.Fatalf("a used link: %d", rec.Code)
	}
	if rec := s.Do(claimReq(token, body)); rec.Code != 409 || !strings.Contains(rec.Body.String(), "Already set up.") {
		t.Fatalf("spent: %d %s", rec.Code, rec.Body)
	}
}

func TestSingleManagedAcceptSetsNoPassword(t *testing.T) {
	var folders []string
	s := singleServer(t, singleOptions(true, &folders))
	secret := secretOf(t, s.Do(claimReq(token, body)))
	if rec := s.Get("/api/claim/"+secret, ""); !strings.Contains(rec.Body.String(), `"managed":true`) {
		t.Fatalf("show: %s", rec.Body)
	}
	rec := s.Do(testkit.Request{Method: http.MethodPost, URL: "/api/claim/" + secret + "/accept", Body: `{"password":"x"}`})
	if rec.Code != 200 {
		t.Fatalf("accept: %d %s", rec.Code, rec.Body)
	}
	user, _ := s.App.FindAuthRecordByEmail("users", "ann@example.com")
	if user.ValidatePassword("x") {
		t.Fatal("a password sent under Yard was set")
	}
}

func TestSingleDeadLinksAndTheLinkBudget(t *testing.T) {
	var folders []string
	o := singleOptions(false, &folders)
	s := singleServer(t, o)
	for i := 0; i < ratelimit.AuthFailuresPerWindow; i++ {
		if rec := s.Do(testkit.Request{Method: http.MethodGet, URL: "/api/claim/nope", RemoteAddr: "10.0.0.1:1"}); rec.Code != 404 {
			t.Fatalf("dead link %d: %d", i, rec.Code)
		}
	}
	rec := s.Do(testkit.Request{Method: http.MethodGet, URL: "/api/claim/nope", RemoteAddr: "10.0.0.1:1"})
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("dead links count as failed sign-ins: %d", rec.Code)
	}
	if o.Failures.Wait("10.0.0.1") <= 0 {
		t.Fatal("the server's budget was not used")
	}
	for i := 0; i < LinkBudget-ratelimit.AuthFailuresPerWindow-1; i++ {
		s.Do(testkit.Request{Method: http.MethodGet, URL: "/api/claim/nope", RemoteAddr: "10.0.0.1:1"})
	}
	rec = s.Do(testkit.Request{Method: http.MethodGet, URL: "/api/claim/nope", RemoteAddr: "10.0.0.1:1"})
	if rec.Code != 429 || !strings.Contains(rec.Body.String(), "Too many requests. Please try again later.") {
		t.Fatalf("link budget: %d %s", rec.Code, rec.Body)
	}
	if rec := s.Get("/api/claim/nope", ""); rec.Code != 404 {
		t.Fatalf("another client: %d", rec.Code)
	}
}

func TestSingleBodyRulesAndAnInstallWithUsers(t *testing.T) {
	var folders []string
	s := singleServer(t, singleOptions(false, &folders))
	bad := strings.Replace(body, "Europe/Amsterdam", "Mars/Base", 1)
	if rec := s.Do(claimReq(token, bad)); rec.Code != 400 || !strings.Contains(rec.Body.String(), "household.timeZone") {
		t.Fatalf("bad zone: %d %s", rec.Code, rec.Body)
	}
	if rec := s.Do(claimReq(token, strings.Repeat(" ", MaxBody+1))); rec.Code != 400 || !strings.Contains(rec.Body.String(), "larger than 4 KiB") {
		t.Fatalf("big body: %d %s", rec.Code, rec.Body)
	}
	testkit.CreateUser(t, s.App, "first@example.com", "password1234")
	if rec := s.Do(claimReq(token, body)); rec.Code != 409 {
		t.Fatalf("an install with users and no claim: %d", rec.Code)
	}
}

func TestSingleNotReadyIs503BeforeTheToken(t *testing.T) {
	s := harness.NewServer(t, func(app *tests.TestApp) {
		c := NewSingle(SingleOptions{Token: token, Failures: ratelimit.NewAuthFailures()})
		app.OnServe().BindFunc(func(se *core.ServeEvent) error {
			c.RegisterRoutes(se.Router)
			return se.Next()
		})
	})
	if rec := s.Do(claimReq("wrong", body)); rec.Code != 503 || !strings.Contains(rec.Body.String(), "Not ready yet.") {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
}
