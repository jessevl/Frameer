// @file token.go
// @description The id token Yard issues for "Continue with Yard" is checked by go/suitetoken (Managed.v, built in New from the app's sign-in key, <PREFIX>_YARD_URL and client id): strict base64url, alg exactly HS256, the signature before the claims, iss and aud exact, iat required and before exp, exp in the future and at most 10 minutes ahead, sub per the contract's pattern, the nonce equal to the posted one, jti single-use. Claims is its type, under the name the apps' UpsertFromToken already uses.
// Used by: signin.go and each app's UpsertFromToken. Contract: each app's docs/api/suite-accounts.md.
package suite

import "github.com/jessevl/frameer/go/suitetoken"

// Claims are the token claims an app reads.
type Claims = suitetoken.Claims
