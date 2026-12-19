// @file guard_test.go
// @description Tests of the marker rules: first start writes it, a later start with it passes, another instance's marker stops the start, an install from before the guard is adopted, and an empty folder under a state that lists files is refused (no Lost: Lighthouse) or rewritten after a note (Lost returns nil: Harbour).
package filesguard

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const marker = ".app-files"

var refuse = Guard{Marker: marker}

func listed(v bool) func() (bool, error) { return func() (bool, error) { return v, nil } }

func TestFirstStartWritesMarkerAndLaterStartPasses(t *testing.T) {
	state, files := t.TempDir(), filepath.Join(t.TempDir(), "files")
	if err := refuse.Check(state, files, listed(false)); err != nil {
		t.Fatal(err)
	}
	id, _ := os.ReadFile(filepath.Join(state, idFile))
	got, err := os.ReadFile(filepath.Join(files, marker))
	if err != nil || strings.TrimSpace(string(got)) != strings.TrimSpace(string(id)) || len(id) < 16 {
		t.Fatalf("marker %q id %q err %v", got, id, err)
	}
	if err := refuse.Check(state, files, listed(true)); err != nil {
		t.Fatalf("second start: %v", err)
	}
}

func TestMissingMarkerInEmptyFolderWithListedFilesRefuses(t *testing.T) {
	state, files := t.TempDir(), t.TempDir()
	err := refuse.Check(state, files, listed(true))
	want := "files folder " + files + " is empty and has no .app-files but the database lists files; the files disk is probably not mounted; not starting"
	if err == nil || err.Error() != want {
		t.Fatalf("err = %v", err)
	}
	if _, e := os.Stat(filepath.Join(files, marker)); e == nil {
		t.Fatal("marker written on refusal")
	}
	// A folder that does not exist at all is the same case.
	if err := refuse.Check(state, filepath.Join(files, "gone"), listed(true)); err == nil {
		t.Fatal("missing folder passed")
	}
}

func TestLostThatReturnsNilRewritesTheMarker(t *testing.T) {
	state, files := t.TempDir(), t.TempDir()
	var notes []string
	g := Guard{Marker: marker, Lost: func(dir string) error { notes = append(notes, dir); return nil }}
	if err := g.Check(state, files, listed(true)); err != nil || len(notes) != 1 || notes[0] != files {
		t.Fatalf("err %v notes %q", err, notes)
	}
	if _, e := os.Stat(filepath.Join(files, marker)); e != nil {
		t.Fatal("no fresh marker")
	}
	if err := g.Check(state, filepath.Join(files, "gone"), listed(true)); err != nil {
		t.Fatal(err)
	}
	if _, e := os.Stat(filepath.Join(files, "gone", marker)); e != nil {
		t.Fatal("the missing folder was not created with a marker")
	}
}

func TestLostErrorStopsTheStart(t *testing.T) {
	stop := errors.New("stop")
	g := Guard{Marker: marker, Lost: func(string) error { return stop }}
	if err := g.Check(t.TempDir(), t.TempDir(), listed(true)); !errors.Is(err, stop) {
		t.Fatalf("err = %v", err)
	}
}

func TestOtherInstanceMarkerRefuses(t *testing.T) {
	state, files := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(files, marker), []byte("someone-else\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	err := refuse.Check(state, files, listed(false))
	if err == nil || !strings.Contains(err.Error(), "another instance (its .app-files names \"someone-else\"") {
		t.Fatalf("err = %v", err)
	}
}

func TestExistingFilesWithoutMarkerAreAdopted(t *testing.T) {
	state, files := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(files, "a.bin"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := refuse.Check(state, files, listed(true)); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(files, marker)); err != nil {
		t.Fatal(err)
	}
}

func TestHasFilesErrorStopsTheStart(t *testing.T) {
	err := refuse.Check(t.TempDir(), t.TempDir(), func() (bool, error) { return false, errors.New("db down") })
	if err == nil || err.Error() != "check state for files: db down" {
		t.Fatalf("err = %v", err)
	}
}

func TestIdIsStable(t *testing.T) {
	state := t.TempDir()
	a, _ := instanceID(state)
	b, _ := instanceID(state)
	if a == "" || a != b {
		t.Fatalf("%q %q", a, b)
	}
}
