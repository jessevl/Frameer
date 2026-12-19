// @file logmask_test.go
// @description Mask on Harbour's link table, the pattern New builds against each app's former hand-written one, and Register on a saved log row.
package logmask

import (
	"testing"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tests"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/types"
)

var harbour = []string{"api/invitations", "invite", "api/claim", "claim", "api/care/answers", "answer", "api/feed", "api/devices/setup", "api/mail/img", "api/server/backup-files"}

func TestMask(t *testing.T) {
	m := New(harbour...)
	for in, want := range map[string]string{
		"https://h.example/invite/abc-DEF_1": "https://h.example/invite/[token]",
		"/api/invitations/abc/accept":        "/api/invitations/[token]/accept",
		"/api/care/answers/abc?a=yes":        "/api/care/answers/[token]?a=yes",
		"/answer/abc?a=no":                   "/answer/[token]?a=no",
		"/api/devices/setup/abc":             "/api/devices/setup/[token]",
		"/api/mail/img/abc":                  "/api/mail/img/[token]",
		"/api/feed/abc/calendar.ics":         "/api/feed/[token]/calendar.ics",
		"/api/server/backup-files/abc":       "/api/server/backup-files/[token]",
		"https://h.example/claim/abc-DEF_1":  "https://h.example/claim/[token]",
		"/api/claim/abc/accept":              "/api/claim/[token]/accept",
		"/api/calendar/range?from=1":         "/api/calendar/range?from=1",
		`GET /claim/abc "x"`:                 `GET /claim/[token] "x"`,
		"/claim/abc#k /api/claim/def&x":      "/claim/[token]#k /api/claim/[token]&x",
	} {
		if got := m.Mask(in); got != want {
			t.Errorf("Mask(%q) = %q, want %q", in, got, want)
		}
	}
}

// New builds each app's pattern from its route prefixes.
func TestNewBuildsTheAppsPatterns(t *testing.T) {
	for _, c := range []struct {
		prefixes []string
		want     string
	}{
		{[]string{"api/claim", "claim"}, `(/(?:api/claim|claim)/)[^/?#\s"'&]+`}, // Drift, Lighthouse, Reel
		{harbour, `(/(?:api/invitations|invite|api/claim|claim|api/care/answers|answer|api/feed|api/devices/setup|api/mail/img|api/server/backup-files)/)[^/?#\s"'&]+`},
	} {
		if got := New(c.prefixes...).tokenPath.String(); got != c.want {
			t.Errorf("New(%q) = %s, want %s", c.prefixes, got, c.want)
		}
	}
}

func TestRegisterMasksSavedLogRows(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(app.Cleanup)
	New("api/claim", "claim").Register(app)
	l := &core.Log{Message: "GET /api/claim/SECRET", Level: 0, Data: types.JSONMap[any]{
		"url":     "/claim/SECRET?x=1",
		"details": map[string]any{"referer": "https://r.example/claim/SECRET"},
		"list":    []any{"/api/claim/SECRET/accept", 3},
		"status":  200,
	}}
	l.Id = core.GenerateDefaultRandomId()
	if err := app.AuxSave(l); err != nil {
		t.Fatal(err)
	}
	if l.Message != "GET /api/claim/[token]" || l.Data["url"] != "/claim/[token]?x=1" ||
		l.Data["details"].(map[string]any)["referer"] != "https://r.example/claim/[token]" ||
		l.Data["list"].([]any)[0] != "/api/claim/[token]/accept" || l.Data["list"].([]any)[1] != 3 || l.Data["status"] != 200 {
		t.Errorf("row not masked: %q %v", l.Message, l.Data)
	}
}
