/**
 * @file index.ts
 * @description The parts of a suite app's service worker that every app's worker has (`@frameer/ui/sw`, in an app `@frameer/sw`): the build's precache list and its revision, precaching the app shell (fetching every file, or reusing what an earlier shell bucket already holds), deleting older buckets on activation, the app shell for navigations, static files from the shell (and, with an asset bucket, hashed build files kept after first use), the network-first development cache, the redirect mark taken off a cached response and the page's "take over" message. The worker itself stays in the app: its routes, its own buckets (Drift's blobs and share target) and its push handling (Harbour).
 * It runs in the worker, so it imports nothing (no React, no DOM) and uses only what a worker has: `caches`, `fetch`, `Request` and `Response`. An app's worker tsconfig (the WebWorker library) includes these files.
 * Used by: the apps' `src/sw/sw.ts`.
 */

/** One file of the build's precache list (`self.__WB_MANIFEST`). A file with no revision has its content hash in its name. */
export interface ManifestEntry {
  url: string;
  revision: string | null;
}

/** The part of an install, activate or fetch event the helpers use. */
export interface WaitUntil {
  waitUntil(promise: Promise<unknown>): void;
}

/** Cached responses are keyed by URL: a request from a script tag, an image or a fetch asks for the same bytes whatever `Vary` says. */
export const SW_MATCH: CacheQueryOptions = { ignoreVary: true };

/** The build's precache list as entries: `self.__WB_MANIFEST`, empty in development. */
export function manifestEntries(manifest: ReadonlyArray<string | ManifestEntry> | undefined): ManifestEntry[] {
  return (manifest ?? []).map((entry) => (typeof entry === 'string' ? { url: entry, revision: null } : entry));
}

/** A short hash of the build's file list: a new build gets a new shell bucket and the old one is deleted on activation. */
export function revisionOf(list: readonly ManifestEntry[]): string {
  let hash = 5381;
  for (const char of list.map((entry) => `${entry.url}@${entry.revision ?? ''}`).join('\n')) hash = ((hash << 5) + hash + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

/**
 * The response to keep in the cache: a response that came through a redirect (the server answers `/index.html` with a 301 to `/`) is copied without its redirected flag. Chrome refuses a response marked redirected as the answer to a navigation (`net::ERR_FAILED`), so the shell kept as it came would break every page load under the worker.
 */
export function cacheable(response: Response): Response {
  if (!response.redirected) return response;
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/** Vite's content-hashed output: a URL there always means the same bytes, so a kept copy never goes stale. */
export function isHashedAsset(pathname: string): boolean {
  return pathname.startsWith('/assets/') && !pathname.includes('..');
}

/** True for the page's "take over now" message (`{ type: 'SKIP_WAITING' }`, sent by the app's update prompt). */
export function isSkipWaiting(data: unknown): boolean {
  return Boolean(data && typeof data === 'object' && 'type' in data && (data as { type: unknown }).type === 'SKIP_WAITING');
}

/** Where a bucket keeps the revision of each unhashed file it holds, so the next install can tell which of them changed (`reuse` only). */
const REVISIONS = '/__revisions.json';

async function revisionsOf(cache: Cache): Promise<Record<string, string>> {
  try {
    const kept = await cache.match(REVISIONS);
    return kept ? ((await kept.json()) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export interface PrecacheOptions {
  /** The shell bucket of this build (`<prefix><revisionOf(entries)>`). */
  cache: string;
  /** What every shell bucket's name starts with: where `reuse` looks for earlier copies. */
  prefix: string;
  /**
   * Fetch only what the shell does not already hold (Harbour). A file with no revision is the same bytes under the same URL in any build; one with a
   * revision is the same bytes when the revision is. Both are copied from an earlier bucket, and only the rest is fetched (an unhashed one fresh, past
   * the browser's cache). The bucket then keeps a list of revisions for the next install. Without it every file is fetched fresh (Drift).
   */
  reuse?: boolean;
}

/** Fills the shell bucket with the build's files; nothing in development (no entries). A file that does not answer 2xx fails the install. */
export async function precacheShell(entries: readonly ManifestEntry[], { cache: name, prefix, reuse = false }: PrecacheOptions): Promise<void> {
  if (entries.length === 0) return;
  const cache = await caches.open(name);
  if (!reuse) {
    await Promise.all(
      entries.map(async (entry) => {
        const response = await fetch(new Request(entry.url, { cache: 'reload' }));
        if (!response.ok) throw new Error(`Could not precache ${entry.url}: ${response.status}`);
        await cache.put(entry.url, cacheable(response));
      }),
    );
    return;
  }
  const earlier: { name: string; cache: Cache; revisions: Record<string, string> }[] = [];
  for (const other of await caches.keys()) {
    if (!other.startsWith(prefix)) continue;
    const old = await caches.open(other);
    earlier.push({ name: other, cache: old, revisions: await revisionsOf(old) });
  }
  const unique = [...new Map(entries.map((entry) => [entry.url, entry])).values()];
  await Promise.all(
    unique.map(async (entry) => {
      for (const old of earlier) {
        if (entry.revision !== null && old.revisions[entry.url] !== entry.revision) continue;
        const kept = await old.cache.match(entry.url, SW_MATCH);
        if (!kept) continue;
        if (old.name !== name) await cache.put(entry.url, kept);
        return;
      }
      const response = await fetch(new Request(entry.url, entry.revision === null ? undefined : { cache: 'reload' }));
      if (!response.ok) throw new Error(`Could not precache ${entry.url}: ${response.status}`);
      await cache.put(entry.url, cacheable(response));
    }),
  );
  const revisions: Record<string, string> = {};
  for (const entry of unique) if (entry.revision !== null) revisions[entry.url] = entry.revision;
  await cache.put(REVISIONS, new Response(JSON.stringify(revisions), { headers: { 'content-type': 'application/json' } }));
}

/** One family of per-build buckets: every bucket starting with `prefix` but `current` is stale. */
export interface BucketFamily {
  prefix: string;
  current: string;
}

/** On activation: deletes the older buckets of each family and the retired names (buckets an older worker used). */
export async function deleteStaleCaches(families: readonly BucketFamily[], retired: readonly string[] = []): Promise<void> {
  for (const name of await caches.keys()) {
    const old = families.some((family) => name.startsWith(family.prefix) && name !== family.current);
    if (old || retired.includes(name)) await caches.delete(name);
  }
}

/** A navigation: the precached app shell (`index`), or the network when it is not there. */
export async function serveShell(request: Request, shell: string, index = '/index.html'): Promise<Response> {
  const cache = await caches.open(shell);
  return (await cache.match(index, SW_MATCH)) ?? fetch(request);
}

export interface StaticOptions {
  /** The shell bucket of this build. */
  shell: string;
  /**
   * A per-build bucket for hashed build files that were not precached (Drift: the office editor's engines, tens of MB): the first copy is kept, so
   * they work offline and are never downloaded twice in one build. Without it such a file always comes from the network.
   */
  assets?: string;
}

/** Any other GET of the app's own files: the shell's copy, else (with `assets`) a kept hashed file, else the network. */
export async function serveStatic(event: WaitUntil, request: Request, { shell, assets }: StaticOptions): Promise<Response> {
  const cache = await caches.open(shell);
  const precached = await cache.match(request, SW_MATCH);
  if (precached) return precached;
  if (!assets) return fetch(request);
  const url = new URL(request.url);
  if (!isHashedAsset(url.pathname)) return fetch(request);
  const bucket = await caches.open(assets);
  const kept = await bucket.match(url.pathname, SW_MATCH);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.status === 200 && !request.headers.has('Range')) event.waitUntil(bucket.put(url.pathname, response.clone()));
  return response;
}

/** Development only (nothing is precached and modules arrive on demand): the network first, the last good copy in `cacheName` when it fails. */
export async function networkFirst(event: WaitUntil, request: Request, cacheName: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  } catch (error) {
    const kept = await cache.match(request, SW_MATCH);
    if (kept) return kept;
    throw error;
  }
}
