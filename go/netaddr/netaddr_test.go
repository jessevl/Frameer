// @file netaddr_test.go
// @description Table tests of IsPrivate (Drift's and Lighthouse's cases) and of the home IPv6 prefixes.
package netaddr

import "testing"

func TestIsPrivate(t *testing.T) {
	for ip, want := range map[string]bool{
		"127.0.0.1": true, "::1": true, "10.1.2.3": true, "172.16.0.1": true, "172.32.0.1": false, "192.168.1.5": true,
		"169.254.1.1": true, "fe80::1": true, "fe80::1%eth0": true, "fd12::1": true, "100.64.0.1": true, "100.127.1.1": true,
		"100.128.0.1": false, "::ffff:192.168.1.5": true, "::ffff:8.8.8.8": false, "8.8.8.8": false,
		"2606:4700::1111": false, "": false, "nope": false,
		// Lighthouse's cases.
		"127.5.5.5": true, "172.31.255.255": true, "192.168.1.20": true, "169.254.10.1": true, "fd12:3456::1": true,
		"100.100.100.100": true, "100.127.255.255": true, "::ffff:127.0.0.1": true,
		"172.15.0.1": false, "100.63.255.255": false, "192.0.2.1": false, "2001:4860:4860::8888": false,
		"garbage": false, "192.168.1": false, "[::1]": false,
		// A zone belongs only on an IPv6 address: an IPv4 address with one, or an empty zone, does not parse and is public.
		"192.168.1.5%eth0": false, "fe80::1%": false,
	} {
		if got := IsPrivate(ip); got != want {
			t.Errorf("IsPrivate(%q) = %v, want %v", ip, got, want)
		}
	}
}

func TestHomeNets(t *testing.T) {
	t.Cleanup(func() { SetHomeNets(nil) })
	const in, out = "2001:db8:50::5", "2001:db8:51::5"
	if IsPrivate(in) {
		t.Fatal("a global address is public until a prefix is stored")
	}
	SetHomeNets([]string{"2001:db8:50::/64", "not a prefix"})
	if !IsPrivate(in) || IsPrivate(out) || IsPrivate("8.8.8.8") {
		t.Errorf("with the prefix: in=%v out=%v", IsPrivate(in), IsPrivate(out))
	}
	SetHomeNets(nil)
	if IsPrivate(in) {
		t.Error("cleared prefixes must not match")
	}
	for s, want := range map[string]bool{
		"2001:db8:50::/64": true, "2001:db8:50::/47": false, "2001:db8:50::/65": false, "2001:db8:4000::/48": true, "2001:db8::/32": false, "2001:db8:50::5/128": false,
		"fd12:3456:789a::/48": false, "192.168.1.0/24": false, "::ffff:10.0.0.0/104": false, "": false,
	} {
		if _, ok := ParseHomeNet(s); ok != want {
			t.Errorf("ParseHomeNet(%q) = %v, want %v", s, ok, want)
		}
	}
}
