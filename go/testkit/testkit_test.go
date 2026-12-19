// @file testkit_test.go
// @description Tests the harness: apps are separate copies of one template, the server sends from the Harness's address unless a request names one, the request options reach the handler, Restart runs the OnServe hooks again, and the record helpers.
package testkit

import (
	"net/http"
	"strconv"
	"strings"
	"testing"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
)

var harness = &Harness{Name: "frameer", RemoteAddr: "192.168.7.7:7777"}

func TestAppsAreSeparateCopies(t *testing.T) {
	a := harness.NewApp(t)
	b := harness.NewApp(t)
	if a.DataDir() == b.DataDir() {
		t.Fatal("two apps share a data dir")
	}
	CreateUser(t, a, "a@example.com", "password1234")
	if n, err := b.CountRecords("users"); err != nil || n != 0 {
		t.Fatalf("the second app sees %d users (%v)", n, err)
	}
	if _, err := b.FindCollectionByNameOrId("users"); err != nil {
		t.Fatalf("the copy lacks the schema: %v", err)
	}
}

func TestNewAppFactoryRunsSetup(t *testing.T) {
	ran := false
	app := harness.NewAppFactory(func(*tests.TestApp) { ran = true })(t)
	defer app.Cleanup()
	if !ran {
		t.Fatal("setup did not run")
	}
}

// echo answers with what the handler saw of the request.
func echo(app *tests.TestApp, builds *int) {
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		*builds++
		se.Router.Any("/echo", func(e *core.RequestEvent) error {
			return e.JSON(http.StatusOK, map[string]string{
				"remote": e.Request.RemoteAddr,
				"type":   e.Request.Header.Get("Content-Type"),
				"length": strconv.FormatInt(e.Request.ContentLength, 10),
				"auth":   e.Request.Header.Get("Authorization"),
				"x":      e.Request.Header.Get("X-Test"),
				"empty":  strconv.Itoa(len(e.Request.Header.Values("X-Empty"))),
			})
		})
		return se.Next()
	})
}

func TestServerRequests(t *testing.T) {
	builds := 0
	s := harness.NewServer(t, func(app *tests.TestApp) { echo(app, &builds) })

	tok := Token(t, CreateUser(t, s.App, "c@example.com", "password1234"))
	rec := s.Do(Request{Method: http.MethodPost, URL: "/echo", Body: "{}", Token: tok, Headers: map[string]string{"X-Test": "1", "X-Empty": ""}})
	body := rec.Body.String()
	for _, want := range []string{`"remote":"192.168.7.7:7777"`, `"type":"application/json"`, `"length":"2"`, `"auth":"` + tok + `"`, `"x":"1"`, `"empty":"0"`} {
		if !strings.Contains(body, want) {
			t.Errorf("default request: %s lacks %s", body, want)
		}
	}

	rec = s.Do(Request{Method: http.MethodPost, URL: "/echo", Body: "abc", RemoteAddr: "203.0.113.5:1", ContentType: "text/plain", Chunked: true})
	body = rec.Body.String()
	for _, want := range []string{`"remote":"203.0.113.5:1"`, `"type":"text/plain"`, `"length":"-1"`} {
		if !strings.Contains(body, want) {
			t.Errorf("request with options: %s lacks %s", body, want)
		}
	}

	if rec := s.Get("/echo", ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"auth":""`) {
		t.Errorf("Get: %d %s", rec.Code, rec.Body)
	}

	s.Restart(t)
	if builds != 2 {
		t.Errorf("OnServe ran %d times, want 2 (start and restart)", builds)
	}
	if rec := s.Get("/echo", ""); rec.Code != http.StatusOK {
		t.Errorf("after the restart: %d", rec.Code)
	}
}

func TestBuildMux(t *testing.T) {
	builds := 0
	app := harness.NewApp(t)
	echo(app, &builds)
	mux, err := BuildMux(app)
	if err != nil || mux == nil || builds != 1 {
		t.Fatalf("mux %v, err %v, builds %d", mux, err, builds)
	}
}

func TestUserHelpers(t *testing.T) {
	app := harness.NewApp(t)
	u := CreateUser(t, app, "b@example.com", "secret-pass-1")
	if !u.Verified() || u.GetString("name") != "b@example.com" || !u.ValidatePassword("secret-pass-1") {
		t.Errorf("user = %v", u)
	}
	if Token(t, u) == "" {
		t.Error("empty token")
	}
}

func TestExplainPlan(t *testing.T) {
	app := harness.NewApp(t)
	plan := ExplainPlan(t, app, "SELECT id FROM users WHERE email = {:e}", dbx.Params{"e": "x"})
	if !strings.Contains(plan, "users") {
		t.Errorf("plan = %q", plan)
	}
}
