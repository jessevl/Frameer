// @file secretbox_test.go
// @description Sealing and opening with AES-256-GCM: a round trip works, damaged and unsealed input fail, never come back as the value, and a value sealed under one label does not open under another.
package secretbox

import (
	"errors"
	"strings"
	"testing"
)

const key = "test-secret-key-for-encryption"

var box = New("test settings secret v1")

func TestRoundtrip(t *testing.T) {
	enc, err := box.Seal("Hello, World!", key)
	if err != nil {
		t.Fatal(err)
	}
	if enc == "Hello, World!" {
		t.Fatal("not encrypted")
	}
	got, err := box.Open(enc, key)
	if err != nil || got != "Hello, World!" {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestDifferentPlaintextsDifferentCiphertexts(t *testing.T) {
	a, _ := box.Seal("aaa", key)
	b, _ := box.Seal("bbb", key)
	if a == b {
		t.Fatal("same ciphertext")
	}
}

func TestRandomNonce(t *testing.T) {
	a, _ := box.Seal("same", key)
	b, _ := box.Seal("same", key)
	if a == b {
		t.Fatal("same plaintext gave the same ciphertext")
	}
	for _, e := range []string{a, b} {
		if got, err := box.Open(e, key); err != nil || got != "same" {
			t.Fatalf("got %q, %v", got, err)
		}
	}
}

func TestWrongKeyFails(t *testing.T) {
	enc, _ := box.Seal("secret", key)
	if _, err := box.Open(enc, "wrong-key"); !errors.Is(err, ErrOpen) {
		t.Fatalf("err = %v, want ErrOpen", err)
	}
}

func TestEmptyAndUnicode(t *testing.T) {
	for _, p := range []string{"", "日本語テスト 🎉"} {
		enc, err := box.Seal(p, key)
		if err != nil {
			t.Fatal(err)
		}
		if got, err := box.Open(enc, key); err != nil || got != p {
			t.Fatalf("%q: got %q, %v", p, got, err)
		}
	}
}

func TestDamagedAndUnsealedInputFail(t *testing.T) {
	enc, _ := box.Seal("secret", key)
	flipped := []byte(enc)
	flipped[len(flipped)-3] ^= 1
	for name, in := range map[string]string{
		"flipped":    string(flipped),
		"plaintext":  "hunter2",
		"short":      "AAAA",
		"empty":      "",
		"truncated":  enc[:len(enc)/2],
		"not base64": strings.Repeat("!", 40),
	} {
		if got, err := box.Open(in, key); !errors.Is(err, ErrOpen) || got != "" {
			t.Errorf("%s: got %q, %v", name, got, err)
		}
	}
}

func TestEmptyKeyRefused(t *testing.T) {
	if _, err := box.Seal("x", ""); err == nil {
		t.Fatal("sealed with an empty key")
	}
}

func TestLabelBindsTheKey(t *testing.T) {
	enc, _ := box.Seal("secret", key)
	if _, err := New("other settings secret v1").Open(enc, key); !errors.Is(err, ErrOpen) {
		t.Fatalf("err = %v, want ErrOpen", err)
	}
}
