/**
 * @file claim.test.ts
 * @description Tests the claim link's two calls: what they send and how each answer is read.
 * Used by: Vitest.
 */
import { describe, expect, it, vi } from 'vitest';
import { acceptClaim, lookupClaim } from './claim';

const callAt = <A extends unknown[]>(mock: { mock: { calls: A[] } }, index: number): A => {
  const call = mock.mock.calls[index];
  if (!call) throw new Error(`fetch call #${index} was never made`);
  return call;
};

const reply = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe('lookupClaim', () => {
  it('asks for the secret on the page origin, uncached and without a referrer', async () => {
    const f = reply(200, { person: { name: 'Jelle', email: 'j@example.com' }, household: { name: 'Home', timeZone: 'Europe/Amsterdam' } });
    const out = await lookupClaim('a/b', f);
    expect(out.kind).toBe('ok');
    expect(f).toHaveBeenCalledWith('/api/claim/a%2Fb', { cache: 'no-store', referrerPolicy: 'no-referrer' });
  });

  it('reads 404 as a dead link and anything else as an error', async () => {
    expect(await lookupClaim('x', reply(404))).toEqual({ kind: 'dead' });
    expect(await lookupClaim('x', reply(500))).toEqual({ kind: 'error' });
    expect(await lookupClaim('x', vi.fn<typeof fetch>(async () => { throw new TypeError('offline'); }))).toEqual({ kind: 'error' });
  });
});

describe('acceptClaim', () => {
  it('posts the password and returns the username and the sign-in token', async () => {
    const f = reply(200, { username: 'j@example.com', token: 'tok.en.sig' });
    expect(await acceptClaim('s', 'correct horse', f)).toEqual({ kind: 'ok', username: 'j@example.com', token: 'tok.en.sig' });
    const [url, init] = callAt(f, 0);
    expect(url).toBe('/api/claim/s/accept');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ password: 'correct horse' }));
  });

  it('tells a dead link, a bad password and a failure apart', async () => {
    expect(await acceptClaim('s', 'pw', reply(404))).toEqual({ kind: 'dead' });
    expect((await acceptClaim('s', 'pw', reply(400))).kind).toBe('invalid');
    expect(await acceptClaim('s', 'pw', reply(503))).toEqual({ kind: 'error' });
  });

  it('is an error when the answer carries no token (an older server)', async () => {
    expect(await acceptClaim('s', 'pw', reply(200, { username: 'j@example.com' }))).toEqual({ kind: 'error' });
  });
});
