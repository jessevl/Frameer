// @file suitetoken.go
// @description The suite sign-in token, both halves (docs: each app's docs/api/suite-accounts.md §4–6): the two keys derived from an app's suite secret, the claims, Yard's signing (sign.go) and the apps' verifying (verify.go). Standard library only, so Yard links it without the apps' PocketBase handlers.
// Used by: Yard (internal/suite: Derive, NewClaims, Sign); the apps' sign-in through Yard (NewVerifier, Verify): go/suite (Drift, Harbour, Reel) and Lighthouse's own handler.
//
// What the token protects and what it doesn't:
//   - The nonce is inside the token, so whoever holds the token can post the matching nonce. The server's nonce check only
//     repeats the browser's login-CSRF check (state and nonce in sessionStorage). Do not rely on it against a stolen
//     token: what protects a token is the URL fragment (never sent to a server, not in Referer), the page dropping the
//     fragment at once, the 120 s lifetime and the single-use jti.
//   - The jti memory is per process. After a restart a token already used and still under 120 s old can be used again.
//     The contract accepts this.
//   - There is no key rotation and no `kid`. Re-keying is replacing the secret in Yard and in the app's .env.
package suitetoken

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"time"
)

const (
	// Alg is the only algorithm: HMAC-SHA256 under the sign-in key.
	Alg = "HS256"
	// PushLabel and SigninLabel derive the two keys from the secret. They never change: a new label is a new contract.
	PushLabel   = "yard-suite-push-v1"
	SigninLabel = "yard-suite-signin-v1"
	// Lifetime is exp - iat of every token Sign is given by NewClaims.
	Lifetime = 120 * time.Second
	// IatSkew is how far ahead of the app's clock a token's iat may be.
	IatSkew = 5 * time.Minute
	// ReplayWindow is how long a verifier remembers a jti, and so also the furthest exp it accepts and the longest
	// exp - iat: a token can never outlive the memory of its jti.
	ReplayWindow = 10 * time.Minute
	// MaxLen is the longest token a verifier reads. Yard's are about 600 bytes.
	MaxLen = 8192
	// maxJti is the longest jti. Yard's is 22 characters (16 random bytes, base64url).
	maxJti = 64
)

// SubPattern is the contract's person id (`sub`), also the {sub} of Yard's push routes.
var SubPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// Claims are exactly the contract's claims, in the JSON order Yard has always signed them.
type Claims struct {
	Iss    string `json:"iss"`
	Aud    string `json:"aud"`
	Sub    string `json:"sub"`
	Iat    int64  `json:"iat"`
	Exp    int64  `json:"exp"`
	Nonce  string `json:"nonce"`
	Jti    string `json:"jti"`
	Name   string `json:"name"`
	Email  string `json:"email"`
	Locale string `json:"locale,omitempty"`
	Role   string `json:"role"`
}

// Keys are the two keys of one app's secret. Neither can become the other, and neither is the secret.
type Keys struct {
	// Push is what Yard sends as `Authorization: Suite <hex>` on the app's push routes.
	Push string
	// Signin is the HS256 key of the sign-in token, 32 bytes.
	Signin []byte
}

// Derive returns the keys of an app's <APP>_SUITE_SECRET: push = HMAC-SHA256(secret, PushLabel) as hex, sign-in =
// HMAC-SHA256(secret, SigninLabel) as raw bytes. The secret must be 32 bytes of hex.
func Derive(secretHex string) (Keys, error) {
	b, err := hex.DecodeString(secretHex)
	if err != nil || len(b) != 32 {
		return Keys{}, errors.New("the suite secret is not 64 hex characters")
	}
	return Keys{Push: hex.EncodeToString(mac(b, PushLabel)), Signin: mac(b, SigninLabel)}, nil
}

func mac(key []byte, msg string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(msg))
	return m.Sum(nil)
}

// checkShape is every rule a token's claims must meet whatever the time: the ones Sign refuses to sign and Verify
// refuses to accept. The reason never contains a claim's value.
func checkShape(c Claims) string {
	switch {
	case c.Iss == "":
		return "no iss"
	case c.Aud == "":
		return "no aud"
	case !SubPattern.MatchString(c.Sub):
		return "bad sub"
	case c.Nonce == "":
		return "no nonce"
	case c.Jti == "" || len(c.Jti) > maxJti:
		return "bad jti"
	case c.Iat <= 0:
		return "no iat"
	case c.Exp <= c.Iat:
		return "exp not after iat"
	case c.Exp-c.Iat > int64(ReplayWindow/time.Second):
		return "lifetime longer than the replay window"
	}
	return ""
}
