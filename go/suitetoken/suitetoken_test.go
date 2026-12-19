// @file suitetoken_test.go
// @description The contract of the suite sign-in token: a golden vector (the labels, the header bytes, the claim order and escaping, the encoding), a round trip for every app, every way a token is refused (ErrRejected) or unreadable (ErrMalformed), the signature checked before the claims are read, Sign refusing what no verifier accepts, one winner among concurrent posts of one token, and a jti forgotten only once its token has expired (F1).
package suitetoken_test

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jessevl/frameer/go/suitetoken"
	"github.com/jessevl/frameer/go/suitetoken/suitetokentest"
)

// The golden vector: a secret, claims, and the push key and tokens they give. If any of these change, every app already
// deployed refuses Yard's tokens.
const (
	goldenSecret = "8f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0"
	goldenPush   = "6742884e4189bbe47f99209980643eef356fd4dbeec0c4a692282ed3ba95f736"
	goldenToken  = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL3lhcmQuZXhhbXBsZSIsImF1ZCI6ImRyaWZ0Iiwic3ViIjoidV84ZjNLLTJhIiwiaWF0IjoxNzY1ODQzMjAwLCJleHAiOjE3NjU4NDMzMjAsIm5vbmNlIjoibjBuY2V-ISIsImp0aSI6IkFBRUNBd1FGQmdjSUNRb0xEQTBPRHciLCJuYW1lIjoiw4VzYSBcdTAwM2PDllx1MDAzZSBcdTAwMjYgXCJRXCIiLCJlbWFpbCI6ImFzYUBleGFtcGxlLmNvbSIsInJvbGUiOiJtZW1iZXIifQ.DeoOCeZPHNdFvKzCZl48VTWW9uq2Slja3cRJYKnDljs"
	goldenLocale = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL3lhcmQuZXhhbXBsZSIsImF1ZCI6InJlZWwiLCJzdWIiOiJwMSIsImlhdCI6MTc2NTg0MzIwMCwiZXhwIjoxNzY1ODQzMzIwLCJub25jZSI6Im4iLCJqdGkiOiJqIiwibmFtZSI6IkIiLCJlbWFpbCI6ImJAeC55IiwibG9jYWxlIjoibmwiLCJyb2xlIjoiYWRtaW4ifQ.fQMa4ft4XOtLqL4rmZKZnRmJhJ3tPuGHBmF-9nC3u44"
	iss          = "https://yard.example"
)

var (
	t0          = time.Unix(1765843200, 0)
	goldenClaim = suitetoken.Claims{Iss: iss, Aud: "drift", Sub: "u_8f3K-2a", Iat: 1765843200, Exp: 1765843320, Nonce: "n0nce~!",
		Jti: "AAECAwQFBgcICQoLDA0ODw", Name: "Åsa <Ö> & \"Q\"", Email: "asa@example.com", Role: "member"}
	hs256 = map[string]string{"alg": "HS256", "typ": "JWT"}
	apps  = []string{"drift", "harbour", "lighthouse", "reel"}
)

func keys(t *testing.T) suitetoken.Keys {
	t.Helper()
	k, err := suitetoken.Derive(goldenSecret)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func verifier(t *testing.T, aud string, at time.Time) *suitetoken.Verifier {
	t.Helper()
	v, err := suitetoken.NewVerifier(keys(t).Signin, iss, aud)
	if err != nil {
		t.Fatal(err)
	}
	v.Now = func() time.Time { return at }
	return v
}

// good is a valid drift token's claims at t0.
func good() suitetoken.Claims {
	return suitetoken.Claims{Iss: iss, Aud: "drift", Sub: "person_1", Iat: t0.Unix(), Exp: t0.Unix() + 120, Nonce: "n0nce",
		Jti: "jti-" + time.Now().Format("150405.000000000"), Name: "Mia", Email: "mia@example.com", Role: "member"}
}

// signRaw signs header and body JSON exactly as given.
func signRaw(header, body string, key []byte) string {
	b := base64.RawURLEncoding
	signing := b.EncodeToString([]byte(header)) + "." + b.EncodeToString([]byte(body))
	m := hmac.New(sha256.New, key)
	m.Write([]byte(signing))
	return signing + "." + b.EncodeToString(m.Sum(nil))
}

// swapMAC is a's header and claims with b's signature.
func swapMAC(a, b string) string {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	return pa[0] + "." + pa[1] + "." + pb[2]
}

// mustSign signs good() claims edited by edit (nil: unchanged) with Sign under the golden key.
func mustSign(t *testing.T, c suitetoken.Claims, edit func(*suitetoken.Claims)) string {
	t.Helper()
	if edit != nil {
		edit(&c)
	}
	tok, err := suitetoken.Sign(c, keys(t).Signin)
	if err != nil {
		t.Fatal(err)
	}
	return tok
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

func TestGoldenVector(t *testing.T) {
	k := keys(t)
	if k.Push != goldenPush {
		t.Errorf("push key = %s", k.Push)
	}
	if len(k.Signin) != 32 || hex.EncodeToString(k.Signin) == k.Push {
		t.Error("the sign-in key is not its own 32 bytes")
	}
	tok, err := suitetoken.Sign(goldenClaim, k.Signin)
	if err != nil || tok != goldenToken {
		t.Fatalf("Sign = %s, %v\nwant  %s", tok, err, goldenToken)
	}
	loc := suitetoken.Claims{Iss: iss, Aud: "reel", Sub: "p1", Iat: 1765843200, Exp: 1765843320, Nonce: "n", Jti: "j", Name: "B", Email: "b@x.y", Locale: "nl", Role: "admin"}
	if tok, err := suitetoken.Sign(loc, k.Signin); err != nil || tok != goldenLocale {
		t.Errorf("Sign with locale = %s, %v", tok, err)
	}
	if tok, _ := suitetokentest.SignWithHeader(hs256, goldenClaim, k.Signin); tok != goldenToken {
		t.Error("SignWithHeader with the HS256 header is not Sign")
	}
	c, err := verifier(t, "drift", t0.Add(30*time.Second)).Verify(goldenToken, "n0nce~!")
	if err != nil || c != goldenClaim {
		t.Fatalf("Verify(golden) = %+v, %v", c, err)
	}
}

func TestRoundTripForEveryApp(t *testing.T) {
	k := keys(t)
	for _, app := range apps {
		c, err := suitetoken.NewClaims(iss+"/", app, "person_1", "n0nce", t0)
		if err != nil {
			t.Fatal(err)
		}
		c.Name, c.Email, c.Role = "Mia", "mia@example.com", "admin"
		if c.Iss != iss || c.Exp-c.Iat != 120 || c.Iat != t0.Unix() {
			t.Errorf("%s: claims = %+v", app, c)
		}
		if raw, err := base64.RawURLEncoding.Strict().DecodeString(c.Jti); err != nil || len(raw) != 16 {
			t.Errorf("%s: jti %q is not 16 bytes of base64url", app, c.Jti)
		}
		tok, err := suitetoken.Sign(c, k.Signin)
		if err != nil {
			t.Fatal(err)
		}
		got, err := verifier(t, app, t0.Add(time.Second)).Verify(tok, "n0nce")
		if err != nil || got != c {
			t.Errorf("%s: Verify = %+v, %v", app, got, err)
		}
		for _, other := range apps {
			if other == app {
				continue
			}
			if _, err := verifier(t, other, t0).Verify(tok, "n0nce"); !errors.Is(err, suitetoken.ErrRejected) {
				t.Errorf("%s's token in %s: %v", app, other, err)
			}
		}
	}
	a, _ := suitetoken.NewClaims(iss, "drift", "p", "n", t0)
	b, _ := suitetoken.NewClaims(iss, "drift", "p", "n", t0)
	if a.Jti == b.Jti {
		t.Error("two tokens share a jti")
	}
}

func TestRejected(t *testing.T) {
	k := keys(t)
	pushRaw, _ := hex.DecodeString(k.Push)
	secretRaw, _ := hex.DecodeString(goldenSecret)
	other, _ := suitetoken.Derive(strings.Repeat("ab", 32))
	with := func(edit func(*suitetoken.Claims)) string {
		c := good()
		edit(&c)
		tok, _ := suitetokentest.SignWithHeader(hs256, c, k.Signin)
		return tok
	}
	header := func(h any) string { tok, _ := suitetokentest.SignWithHeader(h, good(), k.Signin); return tok }
	signed := func(c suitetoken.Claims, key []byte) string {
		tok, _ := suitetokentest.SignWithHeader(hs256, c, key)
		return tok
	}
	none := strings.Split(header(map[string]string{"alg": "none", "typ": "JWT"}), ".")
	t0s := t0.Unix()
	cases := map[string]struct {
		tok, nonce string
	}{
		// The algorithm.
		"alg none":    {tok: none[0] + "." + none[1] + "."},
		"alg HS384":   {tok: header(map[string]string{"alg": "HS384", "typ": "JWT"})},
		"alg RS256":   {tok: header(map[string]string{"alg": "RS256", "typ": "JWT"})},
		"alg hs256":   {tok: header(map[string]string{"alg": "hs256", "typ": "JWT"})},
		"alg ALG key": {tok: header(map[string]string{"ALG": "HS256", "typ": "JWT"})},
		"no alg":      {tok: header(map[string]string{"typ": "JWT"})},
		"alg number":  {tok: header(map[string]any{"alg": 256})},
		"crit":        {tok: header(map[string]any{"alg": "HS256", "crit": []string{"exp"}})},
		"header null": {tok: signRaw(`null`, `{}`, k.Signin)},
		"header text": {tok: signRaw(`nope`, `{}`, k.Signin)},
		// The key.
		"wrong key":           {tok: signed(good(), other.Signin)},
		"the push key":        {tok: signed(good(), pushRaw)},
		"the secret":          {tok: signed(good(), secretRaw)},
		"the secret as text":  {tok: signed(good(), []byte(goldenSecret))},
		"another token's MAC": {tok: swapMAC(signed(good(), k.Signin), with(func(c *suitetoken.Claims) { c.Role = "owner" }))},
		"no signature":        {tok: strings.Join(strings.Split(signed(good(), k.Signin), ".")[:2], ".") + "."},
		// iss and aud.
		"wrong iss":           {tok: with(func(c *suitetoken.Claims) { c.Iss = "https://evil.example" })},
		"iss with trailing /": {tok: with(func(c *suitetoken.Claims) { c.Iss = iss + "/" })},
		"iss with other case": {tok: with(func(c *suitetoken.Claims) { c.Iss = strings.ToUpper(iss) })},
		"another app's aud":   {tok: with(func(c *suitetoken.Claims) { c.Aud = "harbour" })},
		"no aud":              {tok: with(func(c *suitetoken.Claims) { c.Aud = "" })},
		"aud with other case": {tok: with(func(c *suitetoken.Claims) { c.Aud = "Drift" })},
		// The times.
		"expired":                         {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s-200, t0s-80 })},
		"exp == now":                      {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s-120, t0s })},
		"exp beyond the replay window":    {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s+60, t0s+60+600 })},
		"exp far ahead":                   {tok: with(func(c *suitetoken.Claims) { c.Exp = t0s + 86400*365 })},
		"lifetime over the replay window": {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s-300, t0s+301 })},
		"no iat":                          {tok: with(func(c *suitetoken.Claims) { c.Iat = 0 })},
		"iat missing from the JSON":       {tok: signRaw(`{"alg":"HS256","typ":"JWT"}`, `{"iss":"`+iss+`","aud":"drift","sub":"p","exp":`+itoa(t0s+60)+`,"nonce":"n0nce","jti":"j1"}`, k.Signin)},
		"negative iat":                    {tok: with(func(c *suitetoken.Claims) { c.Iat = -1 })},
		"iat past the skew":               {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s+301, t0s+421 })},
		"iat == exp":                      {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s+60, t0s+60 })},
		"iat after exp":                   {tok: with(func(c *suitetoken.Claims) { c.Iat, c.Exp = t0s+90, t0s+60 })},
		// sub, nonce, jti.
		"no sub":           {tok: with(func(c *suitetoken.Claims) { c.Sub = "" })},
		"bad sub":          {tok: with(func(c *suitetoken.Claims) { c.Sub = "a/b" })},
		"sub with a space": {tok: with(func(c *suitetoken.Claims) { c.Sub = "a b" })},
		"65-char sub":      {tok: with(func(c *suitetoken.Claims) { c.Sub = strings.Repeat("a", 65) })},
		"no posted nonce":  {tok: signed(good(), k.Signin), nonce: "-"},
		"wrong nonce":      {tok: signed(good(), k.Signin), nonce: "another"},
		"empty nonces":     {tok: with(func(c *suitetoken.Claims) { c.Nonce = "" }), nonce: "-"},
		"no jti":           {tok: with(func(c *suitetoken.Claims) { c.Jti = "" })},
		"65-byte jti":      {tok: with(func(c *suitetoken.Claims) { c.Jti = strings.Repeat("j", 65) })},
	}
	for name, tc := range cases {
		nonce := "n0nce"
		switch tc.nonce {
		case "":
		case "-":
			nonce = ""
		default:
			nonce = tc.nonce
		}
		if _, err := verifier(t, "drift", t0).Verify(tc.tok, nonce); !errors.Is(err, suitetoken.ErrRejected) {
			t.Errorf("%s: %v, want ErrRejected", name, err)
		}
	}

	// The control: an otherwise identical token passes, and a 64-char sub and jti are fine.
	v := verifier(t, "drift", t0)
	if _, err := v.Verify(with(func(c *suitetoken.Claims) { c.Sub, c.Jti = strings.Repeat("a", 64), strings.Repeat("j", 64) }), "n0nce"); err != nil {
		t.Fatalf("the control was refused: %v", err)
	}
	// A replayed jti.
	tok := signed(good(), k.Signin)
	if _, err := v.Verify(tok, "n0nce"); err != nil {
		t.Fatal(err)
	}
	if _, err := v.Verify(tok, "n0nce"); !errors.Is(err, suitetoken.ErrRejected) {
		t.Errorf("replay: %v", err)
	}
	// A refused token leaves no jti behind.
	v2 := verifier(t, "drift", t0)
	_, _ = v2.Verify(with(func(c *suitetoken.Claims) { c.Aud = "reel" }), "n0nce")
	if n := suitetoken.Remembered(v2); n != 0 {
		t.Errorf("a refused token's jti was remembered (%d)", n)
	}
}

func TestMalformed(t *testing.T) {
	k := keys(t)
	tok, _ := suitetokentest.SignWithHeader(hs256, good(), k.Signin)
	p := strings.Split(tok, ".")
	last := p[2][len(p[2])-1]
	idx := strings.IndexByte(alphabet, last)
	nonCanonical := p[0] + "." + p[1] + "." + p[2][:len(p[2])-1] + string(alphabet[idx|1])
	hdr := `{"alg":"HS256","typ":"JWT"}`
	body := func(rest string) string {
		return `{"iss":"` + iss + `","sub":"p","iat":` + itoa(t0.Unix()) + `,"nonce":"n0nce","jti":"j"` + rest + `}`
	}
	cases := map[string]string{
		"empty":                "",
		"two parts":            p[0] + "." + p[1],
		"four parts":           tok + ".x",
		"bad base64":           p[0] + "." + p[1] + "!." + p[2],
		"std base64 alphabet":  p[0] + "." + strings.ReplaceAll(p[1], "-", "+") + "+." + p[2],
		"padded header":        p[0] + "=." + p[1] + "." + p[2],
		"padded signature":     tok + "=",
		"impossible length":    p[0] + "." + p[1] + "." + p[2] + "AA",
		"non-canonical bits":   nonCanonical,
		"a newline inside":     p[0] + "." + p[1][:10] + "\n" + p[1][10:] + "." + p[2],
		"a CR inside":          p[0] + "\r." + p[1] + "." + p[2],
		"space":                " " + tok,
		"over MaxLen":          mustSign(t, good(), func(c *suitetoken.Claims) { c.Name = strings.Repeat("x", suitetoken.MaxLen) }),
		"claims not JSON":      signRaw(hdr, `{not json`, k.Signin),
		"claims trailing data": signRaw(hdr, body(`,"aud":"drift","exp":`+itoa(t0.Unix()+60))+`{}`, k.Signin),
		"aud as an array":      signRaw(hdr, body(`,"aud":["drift"],"exp":`+itoa(t0.Unix()+60)), k.Signin),
		"exp as a string":      signRaw(hdr, body(`,"aud":"drift","exp":"`+itoa(t0.Unix()+60)+`"`), k.Signin),
		"exp as a float":       signRaw(hdr, body(`,"aud":"drift","exp":`+itoa(t0.Unix()+60)+`.5`), k.Signin),
		"exp with an exponent": signRaw(hdr, body(`,"aud":"drift","exp":1.7e9`), k.Signin),
		"exp past int64":       signRaw(hdr, body(`,"aud":"drift","exp":99999999999999999999`), k.Signin),
		"claims an array":      signRaw(hdr, `[]`, k.Signin),
	}
	for name, tok := range cases {
		if _, err := verifier(t, "drift", t0).Verify(tok, "n0nce"); !errors.Is(err, suitetoken.ErrMalformed) {
			t.Errorf("%s: %v, want ErrMalformed", name, err)
		}
	}
	// Exactly MaxLen is read.
	fill := suitetoken.MaxLen * 3 / 4
	for {
		tok := mustSign(t, good(), func(c *suitetoken.Claims) { c.Name = strings.Repeat("x", fill) })
		if len(tok) <= suitetoken.MaxLen {
			if _, err := verifier(t, "drift", t0).Verify(tok, "n0nce"); err != nil {
				t.Errorf("a %d-byte token: %v", len(tok), err)
			}
			break
		}
		fill--
	}
}

// The claims are not read before the signature holds: garbage claims under a bad MAC are rejected, not malformed.
func TestSignatureBeforeClaims(t *testing.T) {
	other, _ := suitetoken.Derive(strings.Repeat("cd", 32))
	for name, body := range map[string]string{"not JSON": `{not json`, "exp as a string": `{"exp":"soon"}`, "an array": `[1,2]`} {
		tok := signRaw(`{"alg":"HS256","typ":"JWT"}`, body, other.Signin)
		if _, err := verifier(t, "drift", t0).Verify(tok, "n0nce"); !errors.Is(err, suitetoken.ErrRejected) {
			t.Errorf("%s under a wrong key: %v, want ErrRejected", name, err)
		}
	}
}

func TestSignRefuses(t *testing.T) {
	k := keys(t)
	bad := map[string]func(*suitetoken.Claims){
		"no iss":      func(c *suitetoken.Claims) { c.Iss = "" },
		"no aud":      func(c *suitetoken.Claims) { c.Aud = "" },
		"no sub":      func(c *suitetoken.Claims) { c.Sub = "" },
		"bad sub":     func(c *suitetoken.Claims) { c.Sub = "a.b" },
		"65-char sub": func(c *suitetoken.Claims) { c.Sub = strings.Repeat("a", 65) },
		"no nonce":    func(c *suitetoken.Claims) { c.Nonce = "" },
		"no jti":      func(c *suitetoken.Claims) { c.Jti = "" },
		"65-byte jti": func(c *suitetoken.Claims) { c.Jti = strings.Repeat("j", 65) },
		"no iat":      func(c *suitetoken.Claims) { c.Iat = 0 },
		"iat == exp":  func(c *suitetoken.Claims) { c.Exp = c.Iat },
		"long life":   func(c *suitetoken.Claims) { c.Exp = c.Iat + 601 },
	}
	for name, edit := range bad {
		c := good()
		edit(&c)
		if tok, err := suitetoken.Sign(c, k.Signin); err == nil {
			t.Errorf("%s: signed %s", name, tok)
		}
	}
	for _, n := range []int{0, 31, 33, 64} {
		if _, err := suitetoken.Sign(good(), make([]byte, n)); err == nil {
			t.Errorf("signed with a %d-byte key", n)
		}
	}
	// Expired or future tokens can still be made (cmd/suite-check sends them), and a 600 s life is the limit.
	for name, edit := range map[string]func(*suitetoken.Claims){
		"expired":    func(c *suitetoken.Claims) { c.Iat, c.Exp = 1, 121 },
		"future":     func(c *suitetoken.Claims) { c.Iat, c.Exp = c.Iat+900, c.Exp+900 },
		"600 s life": func(c *suitetoken.Claims) { c.Exp = c.Iat + 600 },
	} {
		c := good()
		edit(&c)
		if _, err := suitetoken.Sign(c, k.Signin); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestNewVerifierRefuses(t *testing.T) {
	k := keys(t)
	for name, args := range map[string]struct {
		key      []byte
		iss, aud string
	}{
		"no iss":         {k.Signin, "", "drift"},
		"iss only a /":   {k.Signin, "/", "drift"},
		"no client id":   {k.Signin, iss, ""},
		"no key":         {nil, iss, "drift"},
		"31-byte key":    {k.Signin[:31], iss, "drift"},
		"the secret hex": {[]byte(goldenSecret), iss, "drift"},
	} {
		if _, err := suitetoken.NewVerifier(args.key, args.iss, args.aud); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	// A trailing / on the app's Yard address is trimmed, as Yard trims it in the token.
	v, err := suitetoken.NewVerifier(k.Signin, iss+"/", "drift")
	if err != nil {
		t.Fatal(err)
	}
	v.Now = func() time.Time { return t0 }
	if _, err := v.Verify(mustSign(t, good(), nil), "n0nce"); err != nil {
		t.Errorf("trimmed iss: %v", err)
	}
}

func TestDerive(t *testing.T) {
	for _, s := range []string{"", "zz", strings.Repeat("ab", 31), strings.Repeat("ab", 33), strings.Repeat("ab", 31) + "zz"} {
		if _, err := suitetoken.Derive(s); err == nil {
			t.Errorf("Derive(%q) accepted", s)
		}
	}
	// Upper-case hex is the same secret (Yard and the apps decode it with encoding/hex).
	up, err := suitetoken.Derive(strings.ToUpper(goldenSecret))
	if err != nil || up.Push != goldenPush {
		t.Errorf("upper-case secret: %v", err)
	}
}

// Fifty posts of one token at once: exactly one signs in (run with -race).
func TestConcurrentReplay(t *testing.T) {
	v := verifier(t, "drift", t0)
	tok := mustSign(t, good(), nil)
	var ok atomic.Int32
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := v.Verify(tok, "n0nce"); err == nil {
				ok.Add(1)
			}
		}()
	}
	wg.Wait()
	if ok.Load() != 1 {
		t.Errorf("%d posts signed in, want 1", ok.Load())
	}
}

// A jti is forgotten only after ReplayWindow, and by then the longest-lived token that carried it has expired.
func TestForgottenOnlyOnceExpired(t *testing.T) {
	now := t0
	v := verifier(t, "drift", t0)
	v.Now = func() time.Time { return now }
	longest := mustSign(t, good(), func(c *suitetoken.Claims) { c.Exp = c.Iat + int64(suitetoken.ReplayWindow/time.Second) })
	if _, err := v.Verify(longest, "n0nce"); err != nil {
		t.Fatal(err)
	}
	now = t0.Add(suitetoken.ReplayWindow - time.Second)
	if _, err := v.Verify(longest, "n0nce"); !errors.Is(err, suitetoken.ErrRejected) {
		t.Fatalf("replay inside the window: %v", err)
	}
	now = t0.Add(suitetoken.ReplayWindow + time.Second)
	if _, err := v.Verify(mustSign(t, good(), func(c *suitetoken.Claims) { c.Iat, c.Exp = now.Unix(), now.Unix()+120; c.Jti = "fresh" }), "n0nce"); err != nil {
		t.Fatal(err)
	}
	if n := suitetoken.Remembered(v); n != 1 {
		t.Errorf("remembered %d jtis after the window, want only the fresh one", n)
	}
	if _, err := v.Verify(longest, "n0nce"); !errors.Is(err, suitetoken.ErrRejected) || !strings.Contains(err.Error(), "expired") {
		t.Errorf("the forgotten token: %v, want expired", err)
	}
}
