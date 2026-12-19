// @file service.go
// @description The settings store: values live in the `settings` collection (key, JSON value, scope; (scope, key) unique), one row per (scope, key), behind an in-memory cache. Scope is "system" or "user:<userId>". The app's secrets are sealed at rest with SECRET_KEY and masked in every read the API returns.
// Used by: each app's internal/settings (New, with the app's Options) and, through it, the app's services and routes.
//
// A secret that fails to decrypt reads as empty and is logged, it is never returned as the value; keys and values are
// bounded.
package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/types"

	"github.com/jessevl/frameer/go/secretbox"
)

// Mask is what a secret reads as in the API when it is set.
const Mask = "••••••••"

// Options are what differs between apps.
type Options struct {
	// Box seals and opens the secrets with SECRET_KEY. Its label derives the key: it must never change, or every sealed
	// value becomes unreadable.
	Box secretbox.Box
	// Secrets are the keys sealed at rest and masked in reads (API keys, passwords).
	Secrets []string
	// Defaults are the system settings Seed adds when missing, by key; a stored choice is never overwritten.
	Defaults map[string]any
}

// Limits on what a signed-in user (not only an admin: user-scoped keys are open to everyone) may store.
const (
	maxKeyLen   = 128
	maxValueLen = 64 << 10
)

var keyPattern = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]*$`)

// ErrInvalid marks a key or value the store refuses; the message is safe to show.
var ErrInvalid = errors.New("invalid setting")

// SystemScope is the scope of server-wide settings; UserScope builds a user's.
const SystemScope = "system"

func UserScope(userID string) string { return "user:" + userID }

// Service reads and writes settings. Create it with New and call Seed once at start.
type Service struct {
	app       core.App
	secretKey string
	box       secretbox.Box
	secrets   map[string]bool
	defaults  map[string]any

	mu        sync.RWMutex
	cache     map[string]json.RawMessage // scope + "\x00" + key -> JSON
	listeners []func(scope string, keys []string)
}

// New returns a Service and keeps its cache in step with changes made behind its back (the dashboard, other code).
func New(app core.App, secretKey string, o Options) *Service {
	s := &Service{app: app, secretKey: secretKey, box: o.Box, secrets: map[string]bool{}, defaults: o.Defaults}
	for _, key := range o.Secrets {
		s.secrets[key] = true
	}
	invalidate := func(e *core.RecordEvent) error {
		s.invalidate()
		return e.Next()
	}
	app.OnRecordAfterCreateSuccess("settings").BindFunc(invalidate)
	app.OnRecordAfterUpdateSuccess("settings").BindFunc(invalidate)
	app.OnRecordAfterDeleteSuccess("settings").BindFunc(invalidate)
	return s
}

// IsSecret reports whether a key is sealed at rest and masked in reads.
func (s *Service) IsSecret(key string) bool { return s.secrets[key] }

// SecretValues returns the system secrets in clear, for a log masker only.
func (s *Service) SecretValues() []string {
	var out []string
	for key := range s.secrets {
		if v := s.String(key); v != "" {
			out = append(out, v)
		}
	}
	return out
}

// OnUpdate registers a callback run after Update stored keys (for example to rebuild a client when its key changes).
func (s *Service) OnUpdate(fn func(scope string, keys []string)) {
	s.mu.Lock()
	s.listeners = append(s.listeners, fn)
	s.mu.Unlock()
}

func (s *Service) invalidate() {
	s.mu.Lock()
	s.cache = nil
	s.mu.Unlock()
}

func cacheKey(scope, key string) string { return scope + "\x00" + key }

func (s *Service) load() (map[string]json.RawMessage, error) {
	s.mu.RLock()
	c := s.cache
	s.mu.RUnlock()
	if c != nil {
		return c, nil
	}
	var rows []struct {
		Key   string `db:"key"`
		Value string `db:"value"`
		Scope string `db:"scope"`
	}
	if err := s.app.DB().NewQuery(`SELECT key, value, scope FROM settings`).All(&rows); err != nil {
		return nil, fmt.Errorf("load settings: %w", err)
	}
	c = make(map[string]json.RawMessage, len(rows))
	for _, r := range rows {
		c[cacheKey(r.Scope, r.Key)] = json.RawMessage(r.Value)
	}
	s.mu.Lock()
	s.cache = c
	s.mu.Unlock()
	return c, nil
}

// raw returns the stored JSON of a key.
func (s *Service) raw(scope, key string) (json.RawMessage, bool) {
	c, err := s.load()
	if err != nil {
		s.app.Logger().Error("settings: load failed", "error", err)
		return nil, false
	}
	v, ok := c[cacheKey(scope, key)]
	return v, ok
}

// decode turns stored JSON into a value, opening a sealed secret. A secret that cannot be opened reads as "".
func (s *Service) decode(key string, raw json.RawMessage) any {
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return string(raw)
	}
	if s.secrets[key] {
		if str, ok := v.(string); ok && str != "" {
			plain, err := s.box.Open(str, s.secretKey)
			if err != nil {
				s.app.Logger().Warn("settings: a sealed secret cannot be opened (SECRET_KEY changed?); treating it as unset", "key", key)
				return ""
			}
			return plain
		}
	}
	return v
}

// Get returns a setting's value (a secret in clear, for the server's own use), or false when it is not set.
func (s *Service) Get(key, scope string) (any, bool) {
	raw, ok := s.raw(scope, key)
	if !ok {
		return nil, false
	}
	return s.decode(key, raw), true
}

// Bool reads a boolean system setting; def is used when it is missing or not a boolean.
func (s *Service) Bool(key string, def bool) bool {
	if v, ok := s.Get(key, SystemScope); ok {
		if b, ok := v.(bool); ok {
			return b
		}
	}
	return def
}

// Int reads a numeric system setting; def is used when it is missing or not a number.
func (s *Service) Int(key string, def int) int {
	if v, ok := s.Get(key, SystemScope); ok {
		if f, ok := v.(float64); ok {
			return int(f)
		}
	}
	return def
}

// String reads a string system setting (a secret in clear).
func (s *Service) String(key string) string {
	if v, ok := s.Get(key, SystemScope); ok {
		if str, ok := v.(string); ok {
			return str
		}
	}
	return ""
}

// Strings reads a list-of-strings system setting; def is used when it is missing.
func (s *Service) Strings(key string, def []string) []string {
	v, ok := s.Get(key, SystemScope)
	if !ok {
		return def
	}
	list, ok := v.([]any)
	if !ok {
		return def
	}
	out := make([]string, 0, len(list))
	for _, x := range list {
		if str, ok := x.(string); ok && str != "" {
			out = append(out, str)
		}
	}
	return out
}

// Ints reads a list-of-numbers system setting (TMDB provider ids and the like).
func (s *Service) Ints(key string) []int {
	v, _ := s.Get(key, SystemScope)
	list, _ := v.([]any)
	out := make([]int, 0, len(list))
	for _, x := range list {
		if f, ok := x.(float64); ok {
			out = append(out, int(f))
		}
	}
	return out
}

// UserString reads a string from a person's own scope, falling back to the system value of the same key.
func (s *Service) UserString(userID, key string) string {
	if v, ok := s.Get(key, UserScope(userID)); ok {
		if str, ok := v.(string); ok {
			return str
		}
	}
	return s.String(key)
}

// All returns every setting of a scope, flat, with secrets masked.
func (s *Service) All(scope string) map[string]any {
	out := map[string]any{}
	c, err := s.load()
	if err != nil {
		s.app.Logger().Error("settings: load failed", "error", err)
		return out
	}
	prefix := scope + "\x00"
	for ck, raw := range c {
		if !strings.HasPrefix(ck, prefix) {
			continue
		}
		key := ck[len(prefix):]
		var v any
		if err := json.Unmarshal(raw, &v); err != nil {
			v = string(raw)
		}
		// The sealed text is never shown, only whether there is one.
		if str, ok := v.(string); s.secrets[key] && ok && str != "" {
			v = Mask
		}
		out[key] = v
	}
	return out
}

// Nested turns the flat dot-notation keys of a scope into nested objects. A key that would need a value to be both a
// leaf and an object (`a` and `a.b`) is skipped in sorted order, so the answer is stable.
func (s *Service) Nested(scope string) map[string]any { return s.NestedWhere(scope, nil) }

// NestedWhere is Nested over the keys keep accepts (nil: all).
func (s *Service) NestedWhere(scope string, keep func(key string) bool) map[string]any {
	flat := s.All(scope)
	if keep != nil {
		for k := range flat {
			if !keep(k) {
				delete(flat, k)
			}
		}
	}
	keys := make([]string, 0, len(flat))
	for k := range flat {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	nested := map[string]any{}
keys:
	for _, key := range keys {
		parts := strings.Split(key, ".")
		cur := nested
		for _, p := range parts[:len(parts)-1] {
			next, ok := cur[p]
			if !ok {
				m := map[string]any{}
				cur[p] = m
				cur = m
				continue
			}
			m, isMap := next.(map[string]any)
			if !isMap {
				continue keys
			}
			cur = m
		}
		last := parts[len(parts)-1]
		if _, taken := cur[last]; taken {
			continue
		}
		cur[last] = flat[key]
	}
	return nested
}

// Validate checks a key and value before anything is stored.
func Validate(key string, value any) error {
	if len(key) > maxKeyLen || !keyPattern.MatchString(key) {
		return fmt.Errorf("%w: key %q (letters, digits, '_', '.', '-', at most %d characters)", ErrInvalid, key, maxKeyLen)
	}
	b, err := json.Marshal(value)
	if err != nil || len(b) > maxValueLen {
		return fmt.Errorf("%w: value of %q is too large", ErrInvalid, key)
	}
	return nil
}

// Update stores flat key/value pairs in a scope, sealing secrets. Either all of them are stored or none.
func (s *Service) Update(updates map[string]any, scope string) error {
	type item struct {
		key string
		raw []byte
	}
	items := make([]item, 0, len(updates))
	for key, v := range updates {
		if err := Validate(key, v); err != nil {
			return err
		}
		stored := v
		if str, ok := v.(string); s.secrets[key] && ok && str != "" {
			sealed, err := s.box.Seal(str, s.secretKey)
			if err != nil {
				return fmt.Errorf("seal %s: %w", key, err)
			}
			stored = sealed
		}
		raw, err := json.Marshal(stored)
		if err != nil {
			return fmt.Errorf("%w: value of %q", ErrInvalid, key)
		}
		items = append(items, item{key, raw})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].key < items[j].key })

	err := s.app.RunInTransaction(func(tx core.App) error {
		col, err := tx.FindCollectionByNameOrId("settings")
		if err != nil {
			return err
		}
		for _, it := range items {
			rec, err := tx.FindFirstRecordByFilter(col, "scope = {:scope} && key = {:key}", dbx.Params{"scope": scope, "key": it.key})
			if err != nil {
				rec = core.NewRecord(col)
				rec.Set("key", it.key)
				rec.Set("scope", scope)
			}
			rec.Set("value", types.JSONRaw(it.raw))
			if err := tx.Save(rec); err != nil {
				return fmt.Errorf("save %s: %w", it.key, err)
			}
		}
		return nil
	})
	s.invalidate()
	if err != nil {
		return err
	}
	keys := make([]string, len(items))
	for i, it := range items {
		keys[i] = it.key
	}
	s.mu.RLock()
	ls := slices.Clone(s.listeners)
	s.mu.RUnlock()
	for _, fn := range ls {
		fn(scope, keys)
	}
	return nil
}

// Seed inserts the default system settings that are missing.
func (s *Service) Seed() error {
	missing := map[string]any{}
	for key, value := range s.defaults {
		if _, ok := s.raw(SystemScope, key); !ok {
			missing[key] = value
		}
	}
	if len(missing) == 0 {
		return nil
	}
	return s.Update(missing, SystemScope)
}
