// @file compasstest.go
// @description The shared part of a fake Compass for tests: an httptest server that counts calls per path, answers
// /v1/health without a token, refuses a wrong bearer token with 401 unauthorized, answers 503 busy with Retry-After
// while down, and hands every other call to the app's handler (its capabilities and tasks).
// Used by: Harbour's and Lighthouse's compasstest fakes (each keeps its own answers: Harbour's per-task answers,
// Lighthouse's canned ones), and the kit's compass tests.
package compasstest

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
)

// HealthBody is what /v1/health answers.
const HealthBody = `{"status":"ok","version":"0.1.0"}`

// Options are the app's parts of the fake.
type Options struct {
	// Token is the bearer token the fake accepts.
	Token string
	// BusyRetryAfter is the Retry-After of the 503 busy a down fake answers, in seconds (Harbour "30", Lighthouse "1").
	BusyRetryAfter string
	// Handler answers everything that is not health, a wrong token or a down fake.
	Handler http.Handler
}

// Server is a running fake Compass. Close it when the test ends.
type Server struct {
	*httptest.Server
	o Options

	mu    sync.Mutex
	calls map[string]int
	down  bool
}

// New starts the fake.
func New(o Options) *Server {
	s := &Server{o: o, calls: map[string]int{}}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	return s
}

// SetDown makes every call but health answer 503 busy, or work again.
func (s *Server) SetDown(down bool) {
	s.mu.Lock()
	s.down = down
	s.mu.Unlock()
}

// Count is how often a path was called, health and refused calls included.
func (s *Server) Count(path string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls[path]
}

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.calls[r.URL.Path]++
	down := s.down
	s.mu.Unlock()
	if r.URL.Path == "/v1/health" {
		fmt.Fprint(w, HealthBody)
		return
	}
	if r.Header.Get("Authorization") != "Bearer "+s.o.Token {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	if down {
		w.Header().Set("Retry-After", s.o.BusyRetryAfter)
		Fail(w, http.StatusServiceUnavailable, "busy")
		return
	}
	s.o.Handler.ServeHTTP(w, r)
}

// Fail writes Compass's error body with code as the code and the message.
func Fail(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	fmt.Fprintf(w, `{"error":{"code":%q,"message":%q}}`, code, code)
}

// WriteJSON writes v as a JSON answer.
func WriteJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
