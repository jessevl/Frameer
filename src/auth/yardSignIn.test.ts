/**
 * @file yardSignIn.test.ts
 * @description The browser's half of sign-in with Yard: the /authorize address, state and nonce kept for the return, the fragment cleared, a state that does not match refused; each option: the app's own key, the remembered page (`returnKey`) against the page the start was called on, and the refused paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizeUrl, createYardSignIn, readYardCallback } from './yardSignIn';

const reel = createYardSignIn({ key: 'reel.yard-signin', returnKey: 'reel.sign-in-return', refusePaths: ['/login', '/claim/'] });
const drift = createYardSignIn({ key: 'drift-yard-signin' });

/** Fakes the address the start is called on and catches where it sends the browser; gives the state it saved. */
function startAt(pathname: string, search: string, start: () => void): string {
  const assign = vi.fn();
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign, origin: 'https://app.box.local', pathname, search } as Location);
  start();
  return new URL(String(assign.mock.calls[0]?.[0])).searchParams.get('state') ?? '';
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authorizeUrl', () => {
  it('builds the contract query with %20 in the scope', () => {
    const url = new URL(authorizeUrl('https://box.local', 'reel', 'https://reel.box.local', 's1', 'n1'));
    expect(url.origin + url.pathname).toBe('https://box.local/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'reel',
      response_type: 'id_token',
      response_mode: 'fragment',
      redirect_uri: 'https://reel.box.local/suite/callback',
      scope: 'openid profile email',
      state: 's1',
      nonce: 'n1',
    });
    expect(url.search).toContain('scope=openid%20profile%20email');
  });
});

describe('safeReturnPath', () => {
  it.each([
    ['/drive/f/abc?x=1', '/drive/f/abc?x=1'],
    ['//evil.example', '/'],
    ['https://evil.example', '/'],
    ['/suite/callback', '/'],
    ['/\\evil.example', '/'],
    ['/a\\b', '/'],
    ['\\\\evil.example', '/'],
    ['javascript:alert(1)', '/'],
    ['/ok\r\nSet-Cookie: x', '/'],
    ['', '/'],
  ])('%s becomes %s in every app', (given, want) => {
    expect(drift.safeReturnPath(given)).toBe(want);
    expect(reel.safeReturnPath(given)).toBe(want);
  });

  it.each(['/login', '/claim/abc'])('refuses %s only where the app says so (refusePaths)', (path) => {
    expect(reel.safeReturnPath(path)).toBe('/');
    expect(drift.safeReturnPath(path)).toBe(path);
  });
});

describe('start and return', () => {
  it('keeps state, nonce and the given path for the callback, once, under the app key', () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign, origin: 'https://reel.box.local', pathname: '/pages/today', search: '' } as Location);
    reel.startYardSignIn('https://box.local', 'reel', '/pages/today');
    const target = new URL(String(assign.mock.calls[0]?.[0]));
    expect(target.searchParams.get('redirect_uri')).toBe('https://reel.box.local/suite/callback');
    const state = target.searchParams.get('state') ?? '';
    const nonce = target.searchParams.get('nonce') ?? '';
    expect(state).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(nonce).not.toBe(state);
    expect(JSON.parse(sessionStorage.getItem('reel.yard-signin') ?? '{}')).toMatchObject({ state, nonce });
    expect(reel.takeYardStart(state)).toEqual({ nonce, returnTo: '/pages/today' });
    expect(reel.takeYardStart(state)).toBeNull();
  });

  it('without returnKey, returns to the page it was started on with its whole query', () => {
    const search = '?challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&name=Pixel%209&return=drift%3A%2F%2Flink';
    const state = startAt('/link-device', search, () => drift.startYardSignIn('https://box.local', 'drift'));
    expect(sessionStorage.getItem('drift-yard-signin')).not.toBeNull();
    expect(drift.takeYardStart(state)?.returnTo).toBe(`/link-device${search}`);
  });

  it('with returnKey, returns to the remembered page by default, not the one it was started on', () => {
    reel.rememberReturn('/title/42');
    const state = startAt('/login', '', () => reel.startYardSignIn('https://box.local', 'reel'));
    expect(reel.takeYardStart(state)?.returnTo).toBe('/title/42');
  });

  it('never carries a refused page through the start', () => {
    const state = startAt('/suite/callback', '', () => drift.startYardSignIn('https://box.local', 'drift'));
    expect(drift.takeYardStart(state)?.returnTo).toBe('/');
  });

  it('refuses a state that was not started here, or another app’s start', () => {
    sessionStorage.setItem('reel.yard-signin', JSON.stringify({ state: 'a', nonce: 'n', returnTo: '/' }));
    expect(drift.takeYardStart('a')).toBeNull();
    expect(reel.takeYardStart('b')).toBeNull();
    expect(reel.takeYardStart('')).toBeNull();
    expect(sessionStorage.getItem('reel.yard-signin')).toBeNull();
  });

  it('refuses a saved start that is not JSON or has no nonce, and lands a tampered return on the root', () => {
    sessionStorage.setItem('reel.yard-signin', '{not json');
    expect(reel.takeYardStart('a')).toBeNull();
    sessionStorage.setItem('reel.yard-signin', JSON.stringify({ state: 'a', returnTo: '/' }));
    expect(reel.takeYardStart('a')).toBeNull();
    sessionStorage.setItem('reel.yard-signin', JSON.stringify({ state: 'a', nonce: 'n', returnTo: '//evil.example' }));
    expect(reel.takeYardStart('a')).toEqual({ nonce: 'n', returnTo: '/' });
  });
});

describe('the page a signed-out visit started from (returnKey)', () => {
  it('is kept for the sign-in and given back once', () => {
    reel.rememberReturn('/title/42?x=1');
    expect(sessionStorage.getItem('reel.sign-in-return')).toBe('/title/42?x=1');
    expect(reel.recallReturn()).toBe('/title/42?x=1');
    expect(reel.takeReturn()).toBe('/title/42?x=1');
    expect(reel.takeReturn()).toBe('/');
  });

  it.each(['//evil.example/x', 'https://evil.example', '/\\evil.example', '/login', '/suite/callback'])('never keeps %s', (bad) => {
    reel.rememberReturn('/title/1');
    reel.rememberReturn(bad);
    expect(reel.recallReturn()).toBe('/');
    expect(sessionStorage.getItem('reel.sign-in-return')).toBeNull();
  });

  it('refuses a tampered stored value', () => {
    sessionStorage.setItem('reel.sign-in-return', '//evil.example');
    expect(reel.recallReturn()).toBe('/');
  });

  it('does nothing without returnKey', () => {
    drift.rememberReturn('/title/42');
    expect(sessionStorage.length).toBe(0);
    expect(drift.recallReturn()).toBe('/');
    expect(drift.takeReturn()).toBe('/');
  });
});

describe('readYardCallback', () => {
  it('reads the fragment and clears it from the address bar', () => {
    window.history.replaceState(null, '', '/suite/callback#id_token=a.b.c&state=xyz');
    expect(readYardCallback()).toEqual({ idToken: 'a.b.c', state: 'xyz', error: '' });
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/suite/callback');
  });

  it('gives the same answer again once the fragment is gone (StrictMode renders twice)', () => {
    window.history.replaceState(null, '', '/suite/callback#error=access_denied&state=s2');
    const first = readYardCallback();
    expect(first).toEqual({ idToken: '', state: 's2', error: 'access_denied' });
    expect(readYardCallback()).toBe(first);
  });
});
