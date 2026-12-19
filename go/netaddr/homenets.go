// @file homenets.go
// @description The home IPv6 prefixes Yard detects on the box's LAN and pushes with `PUT /api/suite/config` (`homeNets`). Held in memory (set when the config is saved and loaded at start, only when managed) so IsPrivate never reads the database; standalone the set stays empty.
// Used by: netaddr.go (IsPrivate); each app's internal/suite (gate config). Same rule in Yard's internal/network.
package netaddr

import (
	"net/netip"
	"sync/atomic"
)

// MaxHomeNets bounds the list Yard can push.
const MaxHomeNets = 16

var (
	globalUnicast = netip.MustParsePrefix("2000::/3")
	homeNets      atomic.Pointer[[]netip.Prefix]
)

// ParseHomeNet accepts a masked global IPv6 prefix of /48 to /64 (inside 2000::/3) and returns it.
func ParseHomeNet(s string) (netip.Prefix, bool) {
	p, err := netip.ParsePrefix(s)
	if err != nil || !p.Addr().Is6() || p.Addr().Is4In6() || p.Addr().Zone() != "" {
		return netip.Prefix{}, false
	}
	if p.Bits() < 48 || p.Bits() > 64 || p != p.Masked() || !globalUnicast.Contains(p.Addr()) {
		return netip.Prefix{}, false
	}
	return p, true
}

// SetHomeNets replaces the stored home prefixes; entries that do not parse are skipped. Call it only when managed.
func SetHomeNets(nets []string) {
	var out []netip.Prefix
	for _, s := range nets {
		if p, ok := ParseHomeNet(s); ok {
			out = append(out, p)
		}
	}
	homeNets.Store(&out)
}

func inHomeNets(a netip.Addr) bool {
	ps := homeNets.Load()
	if ps == nil || !a.Is6() {
		return false
	}
	for _, p := range *ps {
		if p.Contains(a) {
			return true
		}
	}
	return false
}
