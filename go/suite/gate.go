// @file gate.go
// @description The Yard gate's half in an app: the public origins Yard's proxy serves the app on and the sign-in address, pushed by `PUT /api/suite/config`, kept in the `_params` table (key `suite_gate`) and read back by `GET /api/suite/config`. On a request whose Host is one of the public origins `GET /api/suite/info` answers the sign-in address as `yardUrl` and `public: true`, and the superuser and `/_/` answer 404. Host matching: lowercased, a trailing dot and the default port :443 dropped; X-Forwarded-Host counts only when the peer is a loopback address.
// Used by: each app's internal/suite (config routes, info) and internal/server (superuser refusal). Contract: each app's docs/api/suite-accounts.md.
package suite

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"

	"ganigeorgiev.com/pocketbase/dbx"
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"

	"github.com/jessevl/frameer/go/netaddr"
)

const gateParam = "suite_gate"

// maxPublicOrigins bounds the list Yard can push (an app has one public name, rarely two).
const maxPublicOrigins = 16

// Gate is what Yard told the app about its public names. The zero value is "none".
type Gate struct {
	PublicOrigins []string `json:"publicOrigins"`
	SigninURL     string   `json:"signinUrl"`
	// HomeNets are the box's global IPv6 LAN prefixes (2000::/3, /48 to /64, masked) that count as home; managed only.
	HomeNets []string `json:"homeNets"`
}

var errGate = errors.New("publicOrigins must be a list of https origins and signinUrl an https origin or empty")

var errHomeNets = errors.New("homeNets must be at most 16 masked IPv6 prefixes in 2000::/3, /48 to /64")

// httpsOrigin returns the origin (scheme://host[:port]) of an https address with no path, or false.
func httpsOrigin(raw string) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.Hostname() == "" {
		return "", false
	}
	return "https://" + strings.ToLower(u.Host), true
}

// ParseGate decodes and validates a PUT body; unknown fields are refused.
func ParseGate(body []byte) (Gate, error) {
	var in struct {
		PublicOrigins []string `json:"publicOrigins"`
		SigninURL     string   `json:"signinUrl"`
		HomeNets      []string `json:"homeNets"`
	}
	dec := json.NewDecoder(strings.NewReader(string(body)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || len(in.PublicOrigins) > maxPublicOrigins {
		return Gate{}, errGate
	}
	if len(in.HomeNets) > netaddr.MaxHomeNets {
		return Gate{}, errHomeNets
	}
	g := Gate{PublicOrigins: []string{}, HomeNets: []string{}}
	for _, n := range in.HomeNets {
		p, ok := netaddr.ParseHomeNet(n)
		if !ok {
			return Gate{}, errHomeNets
		}
		g.HomeNets = append(g.HomeNets, p.String())
	}
	for _, o := range in.PublicOrigins {
		origin, ok := httpsOrigin(o)
		if !ok {
			return Gate{}, errGate
		}
		g.PublicOrigins = append(g.PublicOrigins, origin)
	}
	if in.SigninURL != "" {
		origin, ok := httpsOrigin(in.SigninURL)
		if !ok {
			return Gate{}, errGate
		}
		g.SigninURL = origin
	}
	return g, nil
}

// LoadGate reads the stored gate (the zero value when none or unreadable).
func LoadGate(app core.App) Gate {
	var raw string
	if err := app.DB().NewQuery("SELECT COALESCE(value, '') FROM _params WHERE id = {:id}").Bind(dbx.Params{"id": gateParam}).Row(&raw); err != nil || raw == "" {
		return Gate{PublicOrigins: []string{}, HomeNets: []string{}}
	}
	var g Gate
	if json.Unmarshal([]byte(raw), &g) != nil || g.PublicOrigins == nil {
		g.PublicOrigins = []string{}
	}
	if g.HomeNets == nil {
		g.HomeNets = []string{}
	}
	return g
}

// SaveGate stores the gate; an empty one removes the row. It also replaces the in-memory home prefixes IsPrivate reads.
func SaveGate(app core.App, g Gate) error {
	if err := storeGate(app, g); err != nil {
		return err
	}
	netaddr.SetHomeNets(g.HomeNets)
	return nil
}

// ApplyHomeNets loads the stored home prefixes into memory; call it at start when managed.
func ApplyHomeNets(app core.App) { netaddr.SetHomeNets(LoadGate(app).HomeNets) }

func storeGate(app core.App, g Gate) error {
	if len(g.PublicOrigins) == 0 && g.SigninURL == "" && len(g.HomeNets) == 0 {
		_, err := app.DB().NewQuery("DELETE FROM _params WHERE id = {:id}").Bind(dbx.Params{"id": gateParam}).Execute()
		return err
	}
	b, err := json.Marshal(g)
	if err != nil {
		return err
	}
	_, err = app.DB().NewQuery("INSERT INTO _params (id, value, created, updated) VALUES ({:id}, {:v}, datetime('now'), datetime('now')) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated = excluded.updated").
		Bind(dbx.Params{"id": gateParam, "v": string(b)}).Execute()
	return err
}

// normHost lowercases a host[:port], drops a trailing dot and the default https port.
func normHost(h string) string {
	h = strings.ToLower(strings.TrimSpace(h))
	h = strings.TrimSuffix(h, ":443")
	return strings.TrimSuffix(h, ".")
}

// RequestHost is the host the browser used: the Host header, or X-Forwarded-Host when the peer is loopback.
func RequestHost(r *http.Request) string {
	host := r.Host
	if xf := r.Header.Get("X-Forwarded-Host"); xf != "" {
		if peer, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
			if ip := net.ParseIP(peer); ip != nil && ip.IsLoopback() {
				host, _, _ = strings.Cut(xf, ",")
			}
		}
	}
	return normHost(host)
}

// IsPublicHost reports whether the request came in on one of the public origins.
func (g Gate) IsPublicHost(r *http.Request) bool {
	host := RequestHost(r)
	for _, o := range g.PublicOrigins {
		if normHost(strings.TrimPrefix(o, "https://")) == host {
			return true
		}
	}
	return false
}

// PublicHost reports whether a managed app got this request on one of its public names. Safe on nil.
func (m *Managed) PublicHost(app core.App, r *http.Request) bool {
	return m.On() && LoadGate(app).IsPublicHost(r)
}

// HandleConfigGet answers GET /api/suite/config: the stored gate. The app binds it behind the push key.
func HandleConfigGet(e *core.RequestEvent) error {
	return e.JSON(http.StatusOK, LoadGate(e.App))
}

// HandleConfigPut answers PUT /api/suite/config: it validates and stores the gate (an empty list and address clear
// it) and answers 204. The app binds it behind the push key.
func HandleConfigPut(e *core.RequestEvent) error {
	body, err := io.ReadAll(http.MaxBytesReader(e.Response, e.Request.Body, 8<<10))
	if err != nil {
		return router.NewBadRequestError("Send {publicOrigins, signinUrl, homeNets} as JSON.", nil)
	}
	g, err := ParseGate(body)
	if err != nil {
		return router.NewBadRequestError(err.Error(), nil)
	}
	if err := SaveGate(e.App, g); err != nil {
		return e.InternalServerError("", err)
	}
	return e.NoContent(http.StatusNoContent)
}
