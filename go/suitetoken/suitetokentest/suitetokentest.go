// @file suitetokentest.go
// @description Test helpers for the suite sign-in token: signing any header and any claims (alg none, HS384, a raw secret as key, odd claim types) for negative tests, and a parse that checks only alg and signature for test fakes that make their own claim checks. Never import it from production code: suitetoken.Sign is the only way a product signs.
// Used by: suitetoken's tests, go/suite's tests, Yard's tests and its cmd/suite-check.
package suitetokentest

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jessevl/frameer/go/suitetoken"
)

var b64 = base64.RawURLEncoding

// SignWithHeader signs header and claims (anything that marshals to JSON) with HMAC-SHA256 under key, with no checks.
// With header map[string]string{"alg": "HS256", "typ": "JWT"} and suitetoken.Claims it gives suitetoken.Sign's bytes.
func SignWithHeader(header, claims any, key []byte) (string, error) {
	h, err := json.Marshal(header)
	if err != nil {
		return "", err
	}
	p, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	signing := b64.EncodeToString(h) + "." + b64.EncodeToString(p)
	m := hmac.New(sha256.New, key)
	m.Write([]byte(signing))
	return signing + "." + b64.EncodeToString(m.Sum(nil)), nil
}

// Parse checks only that the header says HS256 and the signature matches key, then decodes the claims. It does not
// check iss, aud, times, nonce or jti: a test fake that plays an app makes those checks itself.
func Parse(token string, key []byte) (suitetoken.Claims, error) {
	var c suitetoken.Claims
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return c, errors.New("not a token")
	}
	var h struct {
		Alg string `json:"alg"`
	}
	hb, err := b64.DecodeString(parts[0])
	if err != nil || json.Unmarshal(hb, &h) != nil || h.Alg != suitetoken.Alg {
		return c, errors.New("the header is not HS256")
	}
	sig, err := b64.DecodeString(parts[2])
	if err != nil {
		return c, errors.New("bad signature encoding")
	}
	m := hmac.New(sha256.New, key)
	m.Write([]byte(parts[0] + "." + parts[1]))
	if !hmac.Equal(sig, m.Sum(nil)) {
		return c, errors.New("the signature does not match")
	}
	pb, err := b64.DecodeString(parts[1])
	if err != nil || json.Unmarshal(pb, &c) != nil {
		return c, errors.New("bad payload")
	}
	return c, nil
}
