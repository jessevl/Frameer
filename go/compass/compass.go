// @file compass.go
// @description The transport of a Compass client (Compass, the suite's local AI service; the contract is
// compass/docs/api.md, "Transport"): the base address, the bearer token, X-Priority, Compass's error body and
// Retry-After as an *Error, a failure to reach it as a *TransportError, the unauthenticated health check, and
// optionally one background call at a time. Each app keeps its own calls (tasks, embeddings, faces, speech, tokens,
// metrics) and its own types for their answers.
// Used by: Drift's, Harbour's and Lighthouse's internal/compass and Yard's Compass admin client.
//
// There are no retries here: Compass answers 503 busy or loading with a Retry-After, and each app's worker decides
// when to try again (Drift's backlog, Lighthouse's rests, Harbour's next mail). Timeouts are the app's http.Client:
// they differ on purpose (a text task on a CPU takes minutes; Yard's admin calls take seconds; Harbour's client
// refuses addresses outside the home network).
package compass

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The two priorities of X-Priority: Now when a person waits, Later for background work.
const (
	Now   = "now"
	Later = "later"
)

// maxErrorBody is how much of an error answer is read.
const maxErrorBody = 64 << 10

// maxHealth is how much of the health answer is read.
const maxHealth = 4 << 20

// Error is a call Compass answered with a status of 300 or more: its code and message from the body
// {"error": {"code", "message"}}, and its Retry-After (503 busy or loading).
type Error struct {
	Status  int
	Code    string
	Message string
	// RetryAfter is Compass's Retry-After in whole seconds; zero when it sent none.
	RetryAfter time.Duration
}

func (e *Error) Error() string {
	return fmt.Sprintf("compass: %d %s %s", e.Status, e.Code, e.Message)
}

// TransportError is a call that got no answer: Compass could not be reached, the connection broke, or (with
// SerialLater) the context ended while waiting for the background line.
type TransportError struct{ Err error }

func (e *TransportError) Error() string { return "compass: " + e.Err.Error() }

// Unwrap gives the cause, so errors.Is(err, context.Canceled) works through it.
func (e *TransportError) Unwrap() error { return e.Err }

// IsLoading reports whether Compass answered 503 loading: a model is not ready yet, so the capabilities are worth
// reading again.
func IsLoading(err error) bool {
	var e *Error
	return errors.As(err, &e) && e.Status == http.StatusServiceUnavailable && e.Code == "loading"
}

// NormalizeURL cleans an address from the environment or Settings: spaces and trailing slashes go, and host:port
// without a scheme gets http:// (Drift).
func NormalizeURL(url string) string {
	url = strings.TrimSpace(url)
	if url != "" && !strings.Contains(url, "://") {
		url = "http://" + url
	}
	return strings.TrimRight(url, "/")
}

// Transport sends requests to Compass. The zero value is ready to use; keep one per client when SerialLater is on.
type Transport struct {
	// DefaultCode is the Code of an error answer whose body names none, and then Message is the status line
	// ("503 Service Unavailable") (Drift: "http"). Empty keeps the body's code and message as they are, empty or not
	// (Harbour, Lighthouse).
	DefaultCode string
	// SerialLater sends background calls (Later) one at a time from this transport, so the app never queues more than
	// one job at Compass; calls a person waits for skip that line (Drift). A call waiting for its turn gives up when
	// its context ends.
	SerialLater bool

	once  sync.Once
	later chan struct{}
}

// Request is one call.
type Request struct {
	// HTTP is the client to send with (its timeout and dialer are the app's); nil is http.DefaultClient.
	HTTP *http.Client
	// URL is Compass's base address; trailing slashes are ignored. Token, when set, is sent as a bearer token.
	URL, Token string
	Method     string
	// Path is the API path, "/v1/text/summary".
	Path string
	// Priority, when set, is sent as X-Priority (Now or Later).
	Priority string
	// ContentType, when set, is the body's type.
	ContentType string
	Body        []byte
}

func noop() {}

// Do sends r. On an answer below 300 it returns the response and done, which closes the body (and frees the
// background line); the caller calls done once it has read what it needs. On 300 or more it reads the error body
// and returns an *Error; when Compass cannot be reached, a *TransportError; when the request cannot be built, that
// error as it is. done is never nil.
func (t *Transport) Do(ctx context.Context, r Request) (*http.Response, func(), error) {
	release := noop
	if t.SerialLater && r.Priority == Later {
		t.once.Do(func() { t.later = make(chan struct{}, 1) })
		select {
		case t.later <- struct{}{}:
		case <-ctx.Done():
			return nil, noop, &TransportError{Err: ctx.Err()}
		}
		release = func() { <-t.later }
	}
	var rd io.Reader
	if r.Body != nil {
		rd = bytes.NewReader(r.Body)
	}
	req, err := http.NewRequestWithContext(ctx, r.Method, strings.TrimRight(r.URL, "/")+r.Path, rd)
	if err != nil {
		release()
		return nil, noop, err
	}
	if r.ContentType != "" {
		req.Header.Set("Content-Type", r.ContentType)
	}
	if r.Token != "" {
		req.Header.Set("Authorization", "Bearer "+r.Token)
	}
	if r.Priority != "" {
		req.Header.Set("X-Priority", r.Priority)
	}
	hc := r.HTTP
	if hc == nil {
		hc = http.DefaultClient
	}
	res, err := hc.Do(req)
	if err != nil {
		release()
		return nil, noop, &TransportError{Err: err}
	}
	if res.StatusCode >= 300 {
		defer release()
		defer res.Body.Close()
		return nil, noop, ErrorOf(res, t.DefaultCode)
	}
	return res, func() { res.Body.Close(); release() }, nil
}

// ErrorOf reads an error answer: the code and message of Compass's error body and its Retry-After. With
// defaultCode set, a body that names no code gives that code and the status line as the message.
func ErrorOf(res *http.Response, defaultCode string) *Error {
	e := &Error{Status: res.StatusCode}
	if defaultCode != "" {
		e.Code, e.Message = defaultCode, res.Status
	}
	var body struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	raw, _ := io.ReadAll(io.LimitReader(res.Body, maxErrorBody))
	if json.Unmarshal(raw, &body) == nil && (defaultCode == "" || body.Error.Code != "") {
		e.Code, e.Message = body.Error.Code, body.Error.Message
	}
	if s, err := strconv.Atoi(res.Header.Get("Retry-After")); err == nil && s > 0 {
		e.RetryAfter = time.Duration(s) * time.Second
	}
	return e
}

// Health is GET /v1/health: whether the process answers ("ok", or "loading" until every model is ready).
type Health struct {
	Status  string `json:"status"`
	Ready   bool   `json:"ready"`
	Version string `json:"version"`
}

// GetHealth reads /v1/health, which needs no token. Any status but 200 is an *Error.
func GetHealth(ctx context.Context, hc *http.Client, url string) (Health, error) {
	var h Health
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(url, "/")+"/v1/health", nil)
	if err != nil {
		return h, err
	}
	if hc == nil {
		hc = http.DefaultClient
	}
	res, err := hc.Do(req)
	if err != nil {
		return h, &TransportError{Err: err}
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return h, ErrorOf(res, "")
	}
	err = json.NewDecoder(io.LimitReader(res.Body, maxHealth)).Decode(&h)
	return h, err
}
