/**
 * @file yardSignIn.ts
 * @description The browser's half of "Continue with Yard" (OpenID Connect implicit flow). `createYardSignIn` binds the app's sessionStorage keys and gives: `startYardSignIn` (makes `state` and `nonce`, 16 random bytes each, base64url, keeps them with the path to return to and goes to Yard's /authorize), `takeYardStart` (checks the state and hands back the nonce and where the person started, once), `safeReturnPath`, and with `returnKey` the guard's remembered page (`rememberReturn`, `recallReturn`, `takeReturn`). `readYardCallback` reads the id token and state from the fragment of /suite/callback and clears them from the address bar; `authorizeUrl` builds the /authorize address.
 * Used by: the apps' sign-in page (start), `YardCallback` (callback) and, in Reel, the signed-in guard (remember).
 */

/** Where Yard sends the browser back; `redirect_uri` is the app's own origin plus this path. */
export const YARD_CALLBACK_PATH = '/suite/callback';

export interface YardSignInOptions {
  /** The sessionStorage key of a started sign-in (state, nonce, where to return). Each app keeps its own, so a sign-in started before an update still finishes. */
  key: string;
  /**
   * The sessionStorage key of the page a signed-out visit started from (`rememberReturn`). With it, `startYardSignIn`
   * returns to that page by default; without it, to the page it was called on, and the remember functions do nothing.
   */
  returnKey?: string;
  /** Path prefixes that are never a place to return to, besides the callback (Reel: its sign-in and claim screens, `['/login', '/claim/']`). */
  refusePaths?: readonly string[];
}

export interface YardSignIn {
  /** A path inside this app to return to; anything else (another site, the callback, a refused path) becomes the root. */
  safeReturnPath: (path: string) => string;
  /** Keeps the page a signed-out visit started from, so either way of signing in can bring the person back to it. Needs `returnKey`. */
  rememberReturn: (path: string) => void;
  /** The page kept by `rememberReturn`, or `/`. */
  recallReturn: () => string;
  /** The kept page, once: it is forgotten after a sign-in used it. */
  takeReturn: () => string;
  /** Leaves for Yard, bringing the person back to `returnTo`. Returns after saving state (the page is about to be replaced). */
  startYardSignIn: (yardUrl: string, clientId: string, returnTo?: string) => void;
  /** The saved start when `state` matches it, else null. Used once: the saved start is removed either way. */
  takeYardStart: (state: string) => { nonce: string; returnTo: string } | null;
}

interface Started {
  state: string;
  nonce: string;
  returnTo: string;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The /authorize address for this app; `redirect_uri` is this app's own origin plus the callback path. */
export function authorizeUrl(yardUrl: string, clientId: string, origin: string, state: string, nonce: string): string {
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: 'id_token',
    response_mode: 'fragment',
    redirect_uri: `${origin}${YARD_CALLBACK_PATH}`,
    scope: 'openid profile email',
    state,
    nonce,
  });
  // URLSearchParams writes spaces as "+"; the contract shows %20.
  return `${yardUrl}/authorize?${query.toString().replace(/\+/g, '%20')}`;
}

export function createYardSignIn({ key, returnKey, refusePaths = [] }: YardSignInOptions): YardSignIn {
  const refused = [YARD_CALLBACK_PATH, ...refusePaths];

  const safeReturnPath = (path: string): string => {
    // Only a same-origin relative path: no `//host`, no scheme, no backslash (browsers read `/\host` as `//host`), no control characters.
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
    if (path.includes('\\') || /[\u0000-\u001f\u007f]/.test(path)) return '/';
    return path.startsWith('/') && !path.startsWith('//') && !refused.some((prefix) => path.startsWith(prefix)) ? path : '/';
  };

  const rememberReturn = (path: string): void => {
    if (!returnKey) return;
    const safe = safeReturnPath(path);
    if (safe === '/') sessionStorage.removeItem(returnKey);
    else sessionStorage.setItem(returnKey, safe);
  };

  const recallReturn = (): string => (returnKey ? safeReturnPath(sessionStorage.getItem(returnKey) ?? '/') : '/');

  const takeReturn = (): string => {
    const path = recallReturn();
    if (returnKey) sessionStorage.removeItem(returnKey);
    return path;
  };

  const startYardSignIn = (yardUrl: string, clientId: string, returnTo?: string): void => {
    const state = randomToken();
    const nonce = randomToken();
    const back = returnTo ?? (returnKey ? recallReturn() : `${window.location.pathname}${window.location.search}`);
    const started: Started = { state, nonce, returnTo: safeReturnPath(back) };
    sessionStorage.setItem(key, JSON.stringify(started));
    window.location.assign(authorizeUrl(yardUrl, clientId, window.location.origin, state, nonce));
  };

  const takeYardStart = (state: string): { nonce: string; returnTo: string } | null => {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw || !state) return null;
    try {
      const started = JSON.parse(raw) as Partial<Started>;
      if (started.state !== state || typeof started.nonce !== 'string') return null;
      return { nonce: started.nonce, returnTo: safeReturnPath(String(started.returnTo ?? '/')) };
    } catch {
      return null;
    }
  };

  return { safeReturnPath, rememberReturn, recallReturn, takeReturn, startYardSignIn, takeYardStart };
}

export interface YardCallbackFragment {
  idToken: string;
  state: string;
  error: string;
}

let lastCallback: YardCallbackFragment | null = null;

/**
 * Reads the fragment and removes it from the address bar and history entry. A second call after the fragment is gone
 * (React StrictMode renders twice) gets the same answer, so the page can read it while rendering.
 */
export function readYardCallback(): YardCallbackFragment {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '' && lastCallback) return lastCallback;
  const params = new URLSearchParams(hash);
  history.replaceState(null, '', window.location.pathname);
  lastCallback = { idToken: params.get('id_token') ?? '', state: params.get('state') ?? '', error: params.get('error') ?? '' };
  return lastCallback;
}
