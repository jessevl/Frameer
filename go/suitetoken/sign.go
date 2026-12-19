// @file sign.go
// @description Yard's half: the claims of a new sign-in token and the compact JWT signed HS256 under the app's sign-in key. The header is always exactly {"alg":"HS256","typ":"JWT"}; nothing here signs another (bad headers for tests are suitetokentest's). A golden test pins the bytes.
// Used by: Yard's internal/suite (oidc.go) and its test helpers.
package suitetoken

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// header is the token header, as base64url.
var header = base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"` + Alg + `","typ":"JWT"}`))

// NewClaims returns the claims of a token issued now for person sub of app aud: iss (trailing "/" trimmed, as the app
// trims its <APP>_YARD_URL), iat = now, exp = iat + Lifetime and a jti of 16 random bytes, base64url. The caller adds
// Name, Email and Role.
func NewClaims(iss, aud, sub, nonce string, now time.Time) (Claims, error) {
	jti := make([]byte, 16)
	if _, err := rand.Read(jti); err != nil {
		return Claims{}, err
	}
	iat := now.Unix()
	return Claims{
		Iss: strings.TrimRight(iss, "/"), Aud: aud, Sub: sub, Iat: iat, Exp: iat + int64(Lifetime/time.Second),
		Nonce: nonce, Jti: base64.RawURLEncoding.EncodeToString(jti),
	}, nil
}

// Sign returns the token for c under the 32-byte sign-in key. It refuses claims every verifier refuses whatever the
// time (empty iss, aud, nonce or jti, a sub outside SubPattern, a jti over 64 bytes, no iat, exp not after iat, a
// lifetime over ReplayWindow); it does not check them against the clock, so an expired token can still be made.
func Sign(c Claims, key []byte) (string, error) {
	if len(key) != 32 {
		return "", errors.New("the sign-in key is not 32 bytes")
	}
	if why := checkShape(c); why != "" {
		return "", errors.New("the claims would never verify: " + why)
	}
	body, err := json.Marshal(c)
	if err != nil {
		return "", err
	}
	signing := header + "." + base64.RawURLEncoding.EncodeToString(body)
	return signing + "." + base64.RawURLEncoding.EncodeToString(mac(key, signing)), nil
}
