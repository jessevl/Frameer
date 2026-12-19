/**
 * @file claim.ts
 * @description The two public calls behind the claim link Yard hands out (docs/api/setup.md): who the link is for, and setting the password. Plain fetches on the page's own origin, because nobody is signed in yet; the link's secret is a credential, so it is only ever sent in these paths and never stored. Both answer in PocketBase's `{message}` shape on failure. Accepting answers the person's sign-in token, so they land in the app without typing the password again.
 * Used by: the apps' /claim page (Lighthouse's ClaimForm, Reel's Claim).
 */
export interface ClaimDetails {
  person: { name: string; email: string };
  household: { name: string; timeZone: string };
  /** True under Yard: nobody has a password there, so the link only opens the app. */
  managed?: boolean;
}

export type ClaimLookup = { kind: 'ok'; details: ClaimDetails } | { kind: 'dead' } | { kind: 'error' };
export type ClaimAccept = { kind: 'ok'; username: string; token: string } | { kind: 'dead' } | { kind: 'invalid'; message: string } | { kind: 'error' };

const path = (secret: string, tail = '') => `/api/claim/${encodeURIComponent(secret)}${tail}`;

/** Look the link up. `dead` is a link that is unknown, used or expired (404). */
export async function lookupClaim(secret: string, fetchImpl: typeof fetch = fetch): Promise<ClaimLookup> {
  try {
    const res = await fetchImpl(path(secret), { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (res.status === 404) return { kind: 'dead' };
    if (!res.ok) return { kind: 'error' };
    return { kind: 'ok', details: (await res.json()) as ClaimDetails };
  } catch {
    return { kind: 'error' };
  }
}

/** Set the password (none under Yard: leave it out). The answer carries the username and a sign-in token. */
export async function acceptClaim(secret: string, password: string | undefined, fetchImpl: typeof fetch = fetch): Promise<ClaimAccept> {
  try {
    const res = await fetchImpl(path(secret, '/accept'), {
      method: 'POST',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(password === undefined ? {} : { password }),
    });
    if (res.status === 404) return { kind: 'dead' };
    if (res.status === 400) return { kind: 'invalid', message: 'Use 8 to 72 characters.' };
    if (!res.ok) return { kind: 'error' };
    const body = (await res.json()) as { username?: string; token?: string };
    return body.username && body.token ? { kind: 'ok', username: body.username, token: body.token } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
