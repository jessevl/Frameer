// @file compass_test.go
// @description Tests the Compass transport against the kit's fake: the headers it sends (and leaves out), the base
// address, the error body in both styles (DefaultCode set or not), Retry-After, a failure to reach Compass and its
// cause, the background line (SerialLater, and not without it), health without a token, IsLoading and NormalizeURL;
// and the fake itself (counts, health, the token, down).
package compass_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jessevl/frameer/go/compass"
	"github.com/jessevl/frameer/go/compass/compasstest"
)

type seen struct{ auth, prio, ctype, body string }

func fake(t *testing.T, h http.HandlerFunc) *compasstest.Server {
	f := compasstest.New(compasstest.Options{Token: "tok", BusyRetryAfter: "30", Handler: h})
	t.Cleanup(f.Close)
	return f
}

func TestDoSendsTheHeadersThatAreSet(t *testing.T) {
	got := make(chan seen, 1)
	f := fake(t, func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got <- seen{r.Header.Get("Authorization"), r.Header.Get("X-Priority"), r.Header.Get("Content-Type"), string(b)}
		compasstest.WriteJSON(w, map[string]string{"ok": "yes"})
	})
	var tr compass.Transport
	res, done, err := tr.Do(context.Background(), compass.Request{URL: f.URL + "//", Token: "tok", Method: http.MethodPost, Path: "/v1/text/summary", Priority: compass.Later, ContentType: "application/json", Body: []byte(`{"input":1}`)})
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(res.Body)
	done()
	if s := <-got; s != (seen{"Bearer tok", "later", "application/json", `{"input":1}`}) || !strings.Contains(string(b), "yes") {
		t.Fatalf("sent %+v, answer %s", s, b)
	}
	if f.Count("/v1/text/summary") != 1 {
		t.Fatal("trailing slashes of the base address are ignored")
	}

	// Without a token, a priority or a type, none of the headers goes.
	_, done, err = tr.Do(context.Background(), compass.Request{URL: f.URL, Method: http.MethodGet, Path: "/v1/health"})
	if err != nil {
		t.Fatal(err)
	}
	done()
	bare := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got <- seen{r.Header.Get("Authorization"), r.Header.Get("X-Priority"), r.Header.Get("Content-Type"), ""}
	}))
	defer bare.Close()
	_, done, _ = tr.Do(context.Background(), compass.Request{URL: bare.URL, Method: http.MethodGet, Path: "/v1/x"})
	done()
	if s := <-got; s != (seen{}) {
		t.Fatalf("headers without values: %+v", s)
	}
}

func TestErrorAnswers(t *testing.T) {
	f := fake(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/loading":
			w.Header().Set("Retry-After", "30")
			compasstest.Fail(w, http.StatusServiceUnavailable, "loading")
		case "/v1/plain":
			w.WriteHeader(http.StatusBadGateway)
		case "/v1/message":
			w.WriteHeader(http.StatusTeapot)
			_, _ = w.Write([]byte(`{"error":{"message":"only a message"}}`))
		default:
			w.Header().Set("Retry-After", "-3")
			compasstest.Fail(w, http.StatusUnprocessableEntity, "unsupported")
		}
	})
	call := func(tr *compass.Transport, path, token string) *compass.Error {
		_, done, err := tr.Do(context.Background(), compass.Request{URL: f.URL, Token: token, Method: http.MethodGet, Path: path})
		done()
		var ce *compass.Error
		if !errors.As(err, &ce) {
			t.Fatalf("%s: %v is not an *Error", path, err)
		}
		return ce
	}
	plain, typed := &compass.Transport{}, &compass.Transport{DefaultCode: "http"}

	e := call(plain, "/v1/loading", "tok")
	if *e != (compass.Error{Status: 503, Code: "loading", Message: "loading", RetryAfter: 30 * time.Second}) || !compass.IsLoading(e) {
		t.Fatalf("loading: %+v", e)
	}
	if e.Error() != "compass: 503 loading loading" {
		t.Fatalf("text %q", e.Error())
	}
	if e := call(plain, "/v1/other", "tok"); e.RetryAfter != 0 || e.Code != "unsupported" || compass.IsLoading(e) {
		t.Fatalf("a Retry-After below one second is none: %+v", e)
	}
	if e := call(plain, "/v1/x", "wrong"); e.Status != 401 || e.Code != "unauthorized" {
		t.Fatalf("token: %+v", e)
	}
	// A body without a code: as it is, or the default code and the status line.
	if e := call(plain, "/v1/plain", "tok"); e.Code != "" || e.Message != "" {
		t.Fatalf("plain, no body: %+v", e)
	}
	if e := call(typed, "/v1/plain", "tok"); e.Code != "http" || e.Message != "502 Bad Gateway" {
		t.Fatalf("typed, no body: %+v", e)
	}
	if e := call(plain, "/v1/message", "tok"); e.Code != "" || e.Message != "only a message" {
		t.Fatalf("plain, message only: %+v", e)
	}
	if e := call(typed, "/v1/message", "tok"); e.Code != "http" || e.Message != "418 I'm a teapot" {
		t.Fatalf("typed, message only: %+v", e)
	}
	if e := call(typed, "/v1/loading", "tok"); e.Code != "loading" || e.Message != "loading" {
		t.Fatalf("typed, with a code: %+v", e)
	}
}

func TestUnreachableIsATransportErrorWithItsCause(t *testing.T) {
	f := fake(t, func(http.ResponseWriter, *http.Request) {})
	url := f.URL
	f.Close()
	var tr compass.Transport
	_, done, err := tr.Do(context.Background(), compass.Request{URL: url, Method: http.MethodGet, Path: "/v1/capabilities"})
	done()
	var te *compass.TransportError
	if !errors.As(err, &te) || !strings.HasPrefix(err.Error(), "compass: ") || err.Error() != "compass: "+te.Err.Error() {
		t.Fatalf("%T %v", err, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, _, err = tr.Do(ctx, compass.Request{URL: url, Method: http.MethodGet, Path: "/v1/capabilities"})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("the cause is reachable: %v", err)
	}
	if _, _, err := tr.Do(context.Background(), compass.Request{URL: url, Method: "BAD METHOD", Path: "/"}); err == nil || errors.As(err, &te) {
		t.Fatalf("a request that cannot be built is returned as it is: %v", err)
	}
}

func TestSerialLaterSendsOneBackgroundCallAtATime(t *testing.T) {
	entered := make(chan string, 4)
	f := fake(t, func(w http.ResponseWriter, r *http.Request) {
		entered <- r.URL.Path
		compasstest.WriteJSON(w, map[string]int{"n": 1})
	})
	later := func(tr *compass.Transport, ctx context.Context, path string) (func(), error) {
		_, done, err := tr.Do(ctx, compass.Request{URL: f.URL, Token: "tok", Method: http.MethodGet, Path: path, Priority: compass.Later})
		return done, err
	}
	tr := &compass.Transport{SerialLater: true}
	done1, err := later(tr, context.Background(), "/v1/a")
	if err != nil {
		t.Fatal(err)
	}
	<-entered
	second := make(chan error, 1)
	go func() {
		done2, err := later(tr, context.Background(), "/v1/b")
		done2()
		second <- err
	}()
	select {
	case p := <-entered:
		t.Fatalf("%s went while the first background call held the line", p)
	case <-time.After(100 * time.Millisecond):
	}
	// A call a person waits for skips the line.
	_, doneNow, err := tr.Do(context.Background(), compass.Request{URL: f.URL, Token: "tok", Method: http.MethodGet, Path: "/v1/now", Priority: compass.Now})
	if err != nil || <-entered != "/v1/now" {
		t.Fatalf("now: %v", err)
	}
	doneNow()
	// A waiting background call gives up with its context.
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if _, err := later(tr, ctx, "/v1/c"); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("waiting call: %v", err)
	}
	done1()
	if err := <-second; err != nil || <-entered != "/v1/b" {
		t.Fatalf("second after the first was done: %v", err)
	}

	// Without SerialLater background calls go side by side.
	free := &compass.Transport{}
	d1, _ := later(free, context.Background(), "/v1/x")
	d2, _ := later(free, context.Background(), "/v1/y")
	d1()
	d2()
	if a, b := <-entered, <-entered; a == b {
		t.Fatal("both calls should have gone")
	}

	// An error answer frees the line too.
	f.SetDown(true)
	if _, err := later(tr, context.Background(), "/v1/d"); err == nil {
		t.Fatal("down")
	}
	f.SetDown(false)
	d, err := later(tr, context.Background(), "/v1/e")
	if err != nil {
		t.Fatalf("the line was not freed after an error: %v", err)
	}
	d()
}

func TestHealthNeedsNoToken(t *testing.T) {
	f := fake(t, func(w http.ResponseWriter, r *http.Request) {})
	h, err := compass.GetHealth(context.Background(), nil, f.URL+"/")
	if err != nil || h.Status != "ok" || h.Version != "0.1.0" {
		t.Fatalf("%+v %v", h, err)
	}
	if f.Count("/v1/health") != 1 {
		t.Fatal("not counted")
	}
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			t.Error("health sent a token")
		}
		compasstest.Fail(w, http.StatusServiceUnavailable, "loading")
	}))
	defer other.Close()
	if _, err := compass.GetHealth(context.Background(), http.DefaultClient, other.URL); !compass.IsLoading(err) {
		t.Fatalf("a status other than 200 is an *Error: %v", err)
	}
}

func TestNormalizeURL(t *testing.T) {
	for in, want := range map[string]string{
		" compass:8040/ ":        "http://compass:8040",
		"https://ai.home.arpa//": "https://ai.home.arpa",
		"":                       "",
	} {
		if got := compass.NormalizeURL(in); got != want {
			t.Errorf("NormalizeURL(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFake(t *testing.T) {
	f := fake(t, func(w http.ResponseWriter, r *http.Request) { compasstest.WriteJSON(w, map[string]string{"task": "x"}) })
	get := func(path, token string) *http.Response {
		req, _ := http.NewRequest(http.MethodGet, f.URL+path, nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res
	}
	if get("/v1/health", "").StatusCode != 200 || get("/v1/text/x", "nope").StatusCode != 401 || get("/v1/text/x", "tok").StatusCode != 200 {
		t.Fatal("health, token, handler")
	}
	f.SetDown(true)
	if res := get("/v1/text/x", "tok"); res.StatusCode != 503 || res.Header.Get("Retry-After") != "30" {
		t.Fatalf("down: %d %q", res.StatusCode, res.Header.Get("Retry-After"))
	}
	if get("/v1/health", "").StatusCode != 200 {
		t.Fatal("health answers while down")
	}
	if f.Count("/v1/text/x") != 3 || f.Count("/v1/health") != 2 {
		t.Fatalf("counts %d %d", f.Count("/v1/text/x"), f.Count("/v1/health"))
	}
}
