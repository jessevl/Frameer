// @file export_test.go
// @description Lets the contract tests (package suitetoken_test, which also imports suitetokentest) see how many token ids a verifier remembers.
package suitetoken

// Remembered is how many jtis v remembers now.
func Remembered(v *Verifier) int {
	v.mu.Lock()
	defer v.mu.Unlock()
	return len(v.seen)
}
