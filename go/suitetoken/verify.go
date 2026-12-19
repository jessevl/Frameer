// @file verify.go
// @description The apps' half: verifies the sign-in token Yard issued for one app. In order: at most MaxLen, three parts of strict base64url with nothing else in them; header alg exactly HS256 (no crit); HMAC-SHA256 under the sign-in key in constant time, before the claims are read; the claims as typed JSON; iss and aud exact; iat present, at most IatSkew ahead and before exp; exp in the future and at most ReplayWindow ahead; sub matches SubPattern, jti 1–64 bytes, the posted nonce non-empty and equal; then the jti is recorded, last, so a forged token cannot fill the memory.
// Used by: the apps' POST /api/suite/signin (Lighthouse's internal/suite; later go/suite's Managed).
package suitetoken

import (
	"crypto/hmac"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

var (
	// ErrMalformed is a token that is not a well-formed token at all (the app answers 400).
	ErrMalformed = errors.New("malformed sign-in token")
	// ErrRejected is every other failure (the app answers one generic 401). The wrapped reason is for the app's debug
	// log only (most often "wrong iss" after the Yard address changed) and never contains a claim's value.
	ErrRejected = errors.New("invalid sign-in token")
)

var strict = base64.RawURLEncoding.Strict()

// Verifier checks one app's tokens and remembers the jti of every token it accepted for ReplayWindow, in this
// process only. Safe for concurrent use.
type Verifier struct {
	key []byte
	iss string
	aud string

	// Now is the clock; nil means time.Now. Set it before the first Verify (tests).
	Now func() time.Time

	mu   sync.Mutex
	seen map[string]time.Time
}

// NewVerifier returns the verifier for the app with client id aud ("drift"), whose <APP>_YARD_URL is iss (a trailing
// "/" is trimmed, as Yard trims it in the token) and whose sign-in key (Derive) is key. It refuses an empty iss or aud
// and a key that is not 32 bytes.
func NewVerifier(key []byte, iss, aud string) (*Verifier, error) {
	iss = strings.TrimRight(iss, "/")
	switch {
	case len(key) != 32:
		return nil, errors.New("the sign-in key is not 32 bytes")
	case iss == "":
		return nil, errors.New("no issuer (the app's Yard address)")
	case aud == "":
		return nil, errors.New("no client id")
	}
	return &Verifier{key: append([]byte(nil), key...), iss: iss, aud: aud, seen: map[string]time.Time{}}, nil
}

func (v *Verifier) now() time.Time {
	if v.Now != nil {
		return v.Now()
	}
	return time.Now()
}

func rejected(why string) error { return fmt.Errorf("%w: %s", ErrRejected, why) }

// Verify checks token against the rules above, with nonce the one the browser posted, and returns its claims.
func (v *Verifier) Verify(token, nonce string) (Claims, error) {
	if len(token) > MaxLen {
		return Claims{}, fmt.Errorf("%w: too long", ErrMalformed)
	}
	for i := 0; i < len(token); i++ {
		// Only the base64url alphabet and the dots: the decoder would skip CR and LF.
		if b := token[i]; !(b >= 'A' && b <= 'Z' || b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-' || b == '_' || b == '.') {
			return Claims{}, fmt.Errorf("%w: not base64url", ErrMalformed)
		}
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return Claims{}, fmt.Errorf("%w: not three parts", ErrMalformed)
	}
	head, err1 := strict.DecodeString(parts[0])
	body, err2 := strict.DecodeString(parts[1])
	sig, err3 := strict.DecodeString(parts[2])
	if err1 != nil || err2 != nil || err3 != nil {
		return Claims{}, fmt.Errorf("%w: bad base64url", ErrMalformed)
	}

	var h map[string]any
	if json.Unmarshal(head, &h) != nil {
		return Claims{}, rejected("bad header")
	}
	if alg, _ := h["alg"].(string); alg != Alg {
		return Claims{}, rejected("wrong alg")
	}
	if _, ok := h["crit"]; ok {
		return Claims{}, rejected("crit header")
	}
	if !hmac.Equal(sig, mac(v.key, parts[0]+"."+parts[1])) {
		return Claims{}, rejected("bad signature")
	}

	var c Claims
	if err := json.Unmarshal(body, &c); err != nil {
		return Claims{}, fmt.Errorf("%w: bad claims", ErrMalformed)
	}
	if c.Iss != v.iss {
		return Claims{}, rejected("wrong iss")
	}
	if c.Aud != v.aud {
		return Claims{}, rejected("wrong aud")
	}
	if why := checkShape(c); why != "" {
		return Claims{}, rejected(why)
	}
	now := v.now()
	switch {
	case c.Iat > now.Add(IatSkew).Unix():
		return Claims{}, rejected("iat in the future")
	case c.Exp <= now.Unix():
		return Claims{}, rejected("expired")
	case c.Exp > now.Add(ReplayWindow).Unix():
		return Claims{}, rejected("exp beyond the replay window")
	case nonce == "" || !hmac.Equal([]byte(c.Nonce), []byte(nonce)):
		return Claims{}, rejected("wrong nonce")
	}
	if !v.remember(c.Jti, now) {
		return Claims{}, rejected("jti replayed")
	}
	return c, nil
}

// remember records a jti and reports false when it was already seen in the last ReplayWindow. Entries older than
// that are dropped on every call: the token they came from has expired by then (exp <= accepted + ReplayWindow).
func (v *Verifier) remember(jti string, now time.Time) bool {
	v.mu.Lock()
	defer v.mu.Unlock()
	for id, at := range v.seen {
		if now.Sub(at) > ReplayWindow {
			delete(v.seen, id)
		}
	}
	if _, dup := v.seen[jti]; dup {
		return false
	}
	v.seen[jti] = now
	return true
}
