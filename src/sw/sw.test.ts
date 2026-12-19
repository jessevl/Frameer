/**
 * @file sw.test.ts
 * @description The service worker parts against an in-memory Cache Storage and a stubbed fetch: the precache list and its revision, the redirect mark taken off, the hashed-file test and the take-over message; precaching with every file fetched fresh (Drift) or with earlier buckets reused by revision (Harbour); stale and retired buckets deleted; the shell for navigations; static files with and without the asset bucket; and the development cache.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SW_MATCH, cacheable, deleteStaleCaches, isHashedAsset, isSkipWaiting, manifestEntries, networkFirst, precacheShell, revisionOf, serveShell, serveStatic } from './index';

const ORIGIN = 'https://app.test';
const key = (input: RequestInfo | URL) => new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, ORIGIN).href;

class FakeCache {
  store = new Map<string, Response>();
  async match(input: RequestInfo | URL, options?: CacheQueryOptions) {
    void options;
    return this.store.get(key(input))?.clone();
  }
  async put(input: RequestInfo | URL, response: Response) {
    this.store.set(key(input), response);
  }
}

class FakeCaches {
  buckets = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.buckets.has(name)) this.buckets.set(name, new FakeCache());
    return this.buckets.get(name) as unknown as Cache;
  }
  async keys() {
    return [...this.buckets.keys()];
  }
  async delete(name: string) {
    return this.buckets.delete(name);
  }
  urls(name: string) {
    return [...(this.buckets.get(name)?.store.keys() ?? [])].sort();
  }
}

let fake: FakeCaches;
let fetched: Array<{ url: string; cache: RequestCache | undefined }>;
let respond: (url: string) => Response | Promise<Response>;

beforeEach(() => {
  fake = new FakeCaches();
  fetched = [];
  respond = (url) => new Response(`body of ${url}`, { status: 200 });
  vi.stubGlobal('caches', fake);
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(input);
    fetched.push({ url: request.url, cache: request.cache });
    return respond(request.url);
  });
});

afterEach(() => vi.unstubAllGlobals());

const waiter = () => {
  const waits: Promise<unknown>[] = [];
  return { event: { waitUntil: (p: Promise<unknown>) => void waits.push(p) }, settle: () => Promise.all(waits) };
};

describe('small parts', () => {
  it('reads the precache list and hashes it as both apps did (a changed hash empties every installed shell)', () => {
    const entries = manifestEntries([`${ORIGIN}/assets/a-1.js`, { url: `${ORIGIN}/index.html`, revision: 'r1' }]);
    expect(entries).toEqual([{ url: `${ORIGIN}/assets/a-1.js`, revision: null }, { url: `${ORIGIN}/index.html`, revision: 'r1' }]);
    expect(manifestEntries(undefined)).toEqual([]);
    expect(revisionOf([{ url: '/index.html', revision: 'abc' }, { url: '/assets/a.js', revision: null }])).toBe('9guzdo');
    expect(revisionOf([])).toBe('45h');
    expect(revisionOf([{ url: '/index.html', revision: 'abd' }])).not.toBe(revisionOf([{ url: '/index.html', revision: 'abc' }]));
  });

  it('takes the redirect mark off a response', async () => {
    const plain = new Response('x', { status: 200 });
    expect(cacheable(plain)).toBe(plain);
    const redirected = new Response('shell', { status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' } });
    Object.defineProperty(redirected, 'redirected', { value: true });
    const copy = cacheable(redirected);
    expect(copy).not.toBe(redirected);
    expect(copy.redirected).toBe(false);
    expect(copy.headers.get('content-type')).toBe('text/html');
    expect(await copy.text()).toBe('shell');
  });

  it('knows hashed build files and the take-over message', () => {
    expect(isHashedAsset('/assets/index-abc.js')).toBe(true);
    expect(isHashedAsset('/assets/../sw.js')).toBe(false);
    expect(isHashedAsset('/index.html')).toBe(false);
    expect(isSkipWaiting({ type: 'SKIP_WAITING' })).toBe(true);
    expect(isSkipWaiting({ type: 'OTHER' })).toBe(false);
    expect(isSkipWaiting('SKIP_WAITING')).toBe(false);
    expect(isSkipWaiting(null)).toBe(false);
    expect(SW_MATCH).toEqual({ ignoreVary: true });
  });
});

describe('precacheShell', () => {
  const entries = [
    { url: `${ORIGIN}/index.html`, revision: 'r1' },
    { url: `${ORIGIN}/assets/app-1.js`, revision: null },
  ];

  it('does nothing in development', async () => {
    await precacheShell([], { cache: 'app-shell-1', prefix: 'app-shell-' });
    expect(fake.buckets.size).toBe(0);
  });

  it('fetches every file fresh without reuse (Drift)', async () => {
    await fake.open('app-shell-old');
    await (await fake.open('app-shell-old')).put(`${ORIGIN}/assets/app-1.js`, new Response('old'));
    await precacheShell(entries, { cache: 'app-shell-1', prefix: 'app-shell-' });
    expect(fetched).toEqual([
      { url: `${ORIGIN}/index.html`, cache: 'reload' },
      { url: `${ORIGIN}/assets/app-1.js`, cache: 'reload' },
    ]);
    expect(fake.urls('app-shell-1')).toEqual([`${ORIGIN}/assets/app-1.js`, `${ORIGIN}/index.html`]);
  });

  it('fails the install on a file that does not answer', async () => {
    respond = (url) => new Response('', { status: url.endsWith('.js') ? 404 : 200 });
    await expect(precacheShell(entries, { cache: 'app-shell-1', prefix: 'app-shell-' })).rejects.toThrow(`Could not precache ${ORIGIN}/assets/app-1.js: 404`);
    await expect(precacheShell(entries, { cache: 'app-shell-1', prefix: 'app-shell-', reuse: true })).rejects.toThrow('404');
  });

  it('reuses what an earlier bucket holds, by revision (Harbour)', async () => {
    await precacheShell(entries, { cache: 'app-shell-1', prefix: 'app-shell-', reuse: true });
    // An unhashed file is fetched past the browser's cache; a hashed one may come from it.
    expect(fetched).toEqual([
      { url: `${ORIGIN}/index.html`, cache: 'reload' },
      { url: `${ORIGIN}/assets/app-1.js`, cache: 'default' },
    ]);
    expect(await (await (await fake.open('app-shell-1')).match('/__revisions.json'))?.json()).toEqual({ [`${ORIGIN}/index.html`]: 'r1' });

    fetched = [];
    const next = [{ url: `${ORIGIN}/index.html`, revision: 'r2' }, { url: `${ORIGIN}/assets/app-1.js`, revision: null }, { url: `${ORIGIN}/assets/app-1.js`, revision: null }];
    await precacheShell(next, { cache: 'app-shell-2', prefix: 'app-shell-', reuse: true });
    // Only the changed file is fetched; the hashed one is copied (once, duplicates dropped).
    expect(fetched).toEqual([{ url: `${ORIGIN}/index.html`, cache: 'reload' }]);
    expect(await (await (await fake.open('app-shell-2')).match(`${ORIGIN}/assets/app-1.js`))?.text()).toBe(`body of ${ORIGIN}/assets/app-1.js`);

    fetched = [];
    await precacheShell(next, { cache: 'app-shell-2', prefix: 'app-shell-', reuse: true });
    expect(fetched).toEqual([]);
  });

  it('ignores buckets of another prefix when reusing', async () => {
    await (await fake.open('other-shell-1')).put(`${ORIGIN}/assets/app-1.js`, new Response('x'));
    await precacheShell(entries.slice(1), { cache: 'app-shell-1', prefix: 'app-shell-', reuse: true });
    expect(fetched).toHaveLength(1);
  });
});

describe('deleteStaleCaches', () => {
  it('keeps the current bucket of each family and drops older and retired ones', async () => {
    for (const name of ['drift-shell-a', 'drift-shell-b', 'drift-assets-a', 'drift-assets-b', 'drift-blobs', 'drift-blobs-2', 'drift-offline-files']) await fake.open(name);
    await deleteStaleCaches([{ prefix: 'drift-shell-', current: 'drift-shell-b' }, { prefix: 'drift-assets-', current: 'drift-assets-b' }], ['drift-blobs']);
    expect([...fake.buckets.keys()].sort()).toEqual(['drift-assets-b', 'drift-blobs-2', 'drift-offline-files', 'drift-shell-b']);
  });

  it('retires nothing by default', async () => {
    for (const name of ['h-shell-a', 'h-shell-b', 'h-dev']) await fake.open(name);
    await deleteStaleCaches([{ prefix: 'h-shell-', current: 'h-shell-b' }]);
    expect([...fake.buckets.keys()].sort()).toEqual(['h-dev', 'h-shell-b']);
  });
});

describe('serving', () => {
  it('answers a navigation with the shell, or the network', async () => {
    const request = new Request(`${ORIGIN}/notes/1`, { headers: { accept: 'text/html' } });
    expect(await (await serveShell(request, 's1')).text()).toBe(`body of ${ORIGIN}/notes/1`);
    await (await fake.open('s1')).put(`${ORIGIN}/index.html`, new Response('shell'));
    expect(await (await serveShell(request, 's1')).text()).toBe('shell');
    await (await fake.open('s1')).put(`${ORIGIN}/app.html`, new Response('other'));
    expect(await (await serveShell(request, 's1', '/app.html')).text()).toBe('other');
  });

  it('serves static files from the shell, else the network (Harbour)', async () => {
    await (await fake.open('s1')).put(`${ORIGIN}/assets/a.js`, new Response('kept'));
    const { event, settle } = waiter();
    expect(await (await serveStatic(event, new Request(`${ORIGIN}/assets/a.js`), { shell: 's1' })).text()).toBe('kept');
    expect(await (await serveStatic(event, new Request(`${ORIGIN}/assets/b.js`), { shell: 's1' })).text()).toBe(`body of ${ORIGIN}/assets/b.js`);
    await settle();
    expect(fake.buckets.has('a1')).toBe(false);
  });

  it('keeps hashed files it was not given in the asset bucket (Drift)', async () => {
    await fake.open('s1');
    const { event, settle } = waiter();
    const options = { shell: 's1', assets: 'a1' };
    expect(await (await serveStatic(event, new Request(`${ORIGIN}/assets/engine.wasm`), options)).text()).toBe(`body of ${ORIGIN}/assets/engine.wasm`);
    await settle();
    expect(fake.urls('a1')).toEqual([`${ORIGIN}/assets/engine.wasm`]);
    fetched = [];
    expect(await (await serveStatic(event, new Request(`${ORIGIN}/assets/engine.wasm`), options)).text()).toBe(`body of ${ORIGIN}/assets/engine.wasm`);
    expect(fetched).toEqual([]);
    // Unhashed files, ranges and failed answers are not kept.
    await serveStatic(event, new Request(`${ORIGIN}/favicon.svg`), options);
    await serveStatic(event, new Request(`${ORIGIN}/assets/video.mp4`, { headers: { Range: 'bytes=0-9' } }), options);
    respond = () => new Response('', { status: 404 });
    await serveStatic(event, new Request(`${ORIGIN}/assets/missing.js`), options);
    await settle();
    expect(fake.urls('a1')).toEqual([`${ORIGIN}/assets/engine.wasm`]);
  });

  it('development: the network first, the last good copy when it fails', async () => {
    const { event, settle } = waiter();
    const request = new Request(`${ORIGIN}/src/main.tsx`);
    expect(await (await networkFirst(event, request, 'dev')).text()).toBe(`body of ${ORIGIN}/src/main.tsx`);
    await settle();
    respond = () => Promise.reject(new TypeError('offline'));
    expect(await (await networkFirst(event, request, 'dev')).text()).toBe(`body of ${ORIGIN}/src/main.tsx`);
    await expect(networkFirst(event, new Request(`${ORIGIN}/src/other.tsx`), 'dev')).rejects.toThrow('offline');
  });
});
