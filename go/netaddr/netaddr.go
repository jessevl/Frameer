// @file netaddr.go
// @description Which client addresses count as "home": loopback, private, link-local and Tailscale. Everything else, and anything unparseable, is public.
// Used by: each app's internal/server (the database admin is refused from public addresses) and its suite gate. Same ranges as Yard's internal/network.
package netaddr

import (
	"net/netip"
	"strings"
)

var home = []netip.Prefix{
	netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("::1/128"),
	netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("172.16.0.0/12"), netip.MustParsePrefix("192.168.0.0/16"),
	netip.MustParsePrefix("169.254.0.0/16"), netip.MustParsePrefix("fe80::/10"), netip.MustParsePrefix("fc00::/7"),
	netip.MustParsePrefix("100.64.0.0/10"), // Tailscale (also the carrier-grade NAT block)
}

// IsPrivate reports whether ip is a home, loopback or tailnet address. When in doubt (unparseable) it is public.
func IsPrivate(ip string) bool {
	a, err := netip.ParseAddr(strings.TrimSpace(ip))
	if err != nil {
		return false
	}
	a = a.Unmap().WithZone("")
	for _, p := range home {
		if p.Contains(a) {
			return true
		}
	}
	return inHomeNets(a)
}
