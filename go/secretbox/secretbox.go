// @file secretbox.go
// @description Seals and opens small secrets (passwords and API keys an app keeps for a service) with AES-256-GCM. The key comes from SECRET_KEY through HKDF-SHA256 with a fixed info string the app names, not from a bare hash, so a short or reused SECRET_KEY still gives a uniformly random key and the key is bound to this use.
// Used by: Lighthouse's and Reel's settings (and Reel's indexer keys).
//
// Format: base64(nonce(12) || ciphertext || tag(16)).
package secretbox

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
)

// Box seals and opens values under one info label.
type Box struct {
	info string
}

// New returns a Box whose keys are derived with info. The label binds the derived key to its purpose: change it and
// every value sealed under the former one becomes unreadable, so an app keeps its label for good.
func New(info string) Box { return Box{info: info} }

// ErrOpen is returned for any value that cannot be opened (wrong key, damaged, not sealed). Callers must not fall
// back to using the input as the secret.
var ErrOpen = errors.New("secretbox: cannot open value")

func (b Box) aead(secretKey string) (cipher.AEAD, error) {
	if secretKey == "" {
		return nil, errors.New("secretbox: empty SECRET_KEY")
	}
	key, err := hkdf.Key(sha256.New, []byte(secretKey), nil, b.info, 32)
	if err != nil {
		return nil, fmt.Errorf("derive key: %w", err)
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// Seal encrypts plaintext with a random nonce.
func (b Box) Seal(plaintext, secretKey string) (string, error) {
	g, err := b.aead(secretKey)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, g.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", fmt.Errorf("nonce: %w", err)
	}
	return base64.StdEncoding.EncodeToString(g.Seal(nonce, nonce, []byte(plaintext), nil)), nil
}

// Open decrypts a value made by Seal. Any failure is ErrOpen.
func (b Box) Open(encoded, secretKey string) (string, error) {
	g, err := b.aead(secretKey)
	if err != nil {
		return "", err
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(raw) < g.NonceSize()+g.Overhead() {
		return "", ErrOpen
	}
	plain, err := g.Open(nil, raw[:g.NonceSize()], raw[g.NonceSize():], nil)
	if err != nil {
		return "", ErrOpen
	}
	return string(plain), nil
}
