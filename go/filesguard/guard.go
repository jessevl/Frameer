// @file guard.go
// @description The app's half of Yard's files guard: the bulk-files folder holds a marker (".harbour-files") with this instance's id. The id lives in the state folder (pb_data/.instance-id), so a state restored from a backup keeps it and a files disk that belongs to another instance, or an empty mount point where the disk should be, is refused instead of being filled or served as if it were the right one.
// Used by: Harbour's and Lighthouse's internal/server (checkFilesMarker, before anything reads or writes the folder).
//
// Drift's guard is its own design (an instance file named for Drift, a folder under pb_data, its own error texts, an
// index folder that does not count as files) and stays in Drift.
package filesguard

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const idFile = ".instance-id"

// Guard is one app's marker rules.
type Guard struct {
	// Marker is the file the app writes into its files folder: ".harbour-files", ".lighthouse-files".
	Marker string
	// Lost runs when the folder is empty and has no marker but the state lists files. Its error stops the start; nil
	// writes a fresh marker and goes on (Harbour: the mail cache is rebuildable, so it only logs a note). A nil Lost
	// refuses the start: the files disk is probably not mounted (Lighthouse).
	Lost func(filesDir string) error
}

// Check enforces the marker. stateDir is where the app's state lives (it keeps the instance id), filesDir is the bulk
// files folder, and hasFiles says whether the state (the database) lists files. The returned error is one plain line
// and the caller must stop the start with it.
//
// A missing marker is written when the folder is empty and the state lists nothing (first start), and also when the
// folder already holds files (an install from before the guard: the folder is plainly this app's). A marker that
// names another instance stops the start; an empty folder under a state that lists files is Lost's to decide.
func (g Guard) Check(stateDir, filesDir string, hasFiles func() (bool, error)) error {
	id, err := instanceID(stateDir)
	if err != nil {
		return fmt.Errorf("instance id: %w", err)
	}
	marker := filepath.Join(filesDir, g.Marker)
	data, err := os.ReadFile(marker)
	switch {
	case err == nil:
		if got := strings.TrimSpace(string(data)); got != id {
			return fmt.Errorf("files folder %s belongs to another instance (its %s names %q, this one is %q); not starting", filesDir, g.Marker, got, id)
		}
		return nil
	case !errors.Is(err, os.ErrNotExist):
		return fmt.Errorf("read %s: %w", marker, err)
	}
	entries, err := os.ReadDir(filesDir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("read %s: %w", filesDir, err)
	}
	if len(entries) == 0 {
		listed, err := hasFiles()
		if err != nil {
			return fmt.Errorf("check state for files: %w", err)
		}
		if listed {
			if err := g.lost(filesDir); err != nil {
				return err
			}
		}
	}
	if err := os.MkdirAll(filesDir, 0o700); err != nil {
		return fmt.Errorf("create %s: %w", filesDir, err)
	}
	if err := os.WriteFile(marker, []byte(id+"\n"), 0o600); err != nil {
		return fmt.Errorf("write %s: %w", marker, err)
	}
	return nil
}

func (g Guard) lost(filesDir string) error {
	if g.Lost != nil {
		return g.Lost(filesDir)
	}
	return fmt.Errorf("files folder %s is empty and has no %s but the database lists files; the files disk is probably not mounted; not starting", filesDir, g.Marker)
}

// instanceID returns the stable id of this instance, creating it on first use.
func instanceID(stateDir string) (string, error) {
	path := filepath.Join(stateDir, idFile)
	if b, err := os.ReadFile(path); err == nil {
		if id := strings.TrimSpace(string(b)); id != "" {
			return id, nil
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	id := hex.EncodeToString(raw)
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		return "", err
	}
	if err := os.WriteFile(path, []byte(id+"\n"), 0o600); err != nil {
		return "", err
	}
	return id, nil
}
