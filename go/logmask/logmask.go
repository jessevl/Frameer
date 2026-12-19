// @file logmask.go
// @description Masks the secret segment of capability links in PocketBase's request log. The log keeps each request's URL in `_logs` for days, and a link whose last path segment is a token (a setup claim, an invitation, a feed) is a capability (only its hash is stored), so the log must not hold it either.
// Used by: each app's internal/server (Setup), which names its own token routes.
package logmask

import (
	"regexp"
	"strings"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// Masker masks the token segment of the links under its routes.
type Masker struct {
	tokenPath *regexp.Regexp
}

// New returns a Masker for the routes whose last path segment is the token, given as path prefixes without slashes at
// either end ("api/claim", "claim"): the API routes and the pages that carry the same token. The segment after a
// prefix, up to the next `/`, `?`, `#`, space, quote or `&`, becomes `[token]`.
func New(prefixes ...string) *Masker {
	quoted := make([]string, len(prefixes))
	for i, p := range prefixes {
		quoted[i] = regexp.QuoteMeta(p)
	}
	return &Masker{tokenPath: regexp.MustCompile(`(/(?:` + strings.Join(quoted, "|") + `)/)[^/?#\s"'&]+`)}
}

// Mask replaces the token of every such link in s.
func (m *Masker) Mask(s string) string { return m.tokenPath.ReplaceAllString(s, "${1}[token]") }

func (m *Masker) maskValue(v any) any {
	switch x := v.(type) {
	case string:
		return m.Mask(x)
	case map[string]any:
		for k, e := range x {
			x[k] = m.maskValue(e)
		}
		return x
	case []any:
		for i, e := range x {
			x[i] = m.maskValue(e)
		}
		return x
	}
	return v
}

// Register rewrites each log row before it is saved: its message and every string in its data (url, referer, error).
func (m *Masker) Register(app core.App) {
	app.OnModelCreate(core.LogsTableName).BindFunc(func(e *core.ModelEvent) error {
		if l, ok := e.Model.(*core.Log); ok {
			l.Message = m.Mask(l.Message)
			for k, v := range l.Data {
				l.Data[k] = m.maskValue(v)
			}
		}
		return e.Next()
	})
}
