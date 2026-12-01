/**
 * @file suiteApps.ts
 * @description The other suite apps a household has installed, for the rail's app switcher (AppSwitcher). Yard knows them: it hands every suite app it installs a `<PREFIX>_SUITE_APPS` variable ("Name=https://address" pairs, comma-separated, Yard itself included) and keeps it current when an app is installed, moved or removed. Each app's backend serves it, to signed-in people only, as
 *   GET /api/suite/apps → { "apps": [{ "id": "drift", "name": "Drift", "url": "https://drift.home" }] }
 * with an empty list when the variable is not set, so an app installed by hand shows no switcher unless its owner sets the variable themselves.
 * `parseSuiteApps` checks that answer (unknown apps, addresses that are not http(s) and doubles are dropped) and `useSuiteApps` loads it once per page.
 * Used by: the apps' rails.
 */
import { useEffect, useState } from 'react';
import type { SuiteApp } from '../icons/suiteMark';

export interface SuiteLink {
  app: SuiteApp;
  name: string;
  /** The app's address, http(s), without a trailing slash. */
  url: string;
}

const KNOWN: readonly SuiteApp[] = ['drift', 'lighthouse', 'harbour', 'yard', 'reel', 'hearth'];
const NAMES: Record<SuiteApp, string> = { drift: 'Drift', lighthouse: 'Lighthouse', harbour: 'Harbour', yard: 'Yard', reel: 'Reel', hearth: 'Hearth' };

function asApp(value: unknown): SuiteApp | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return (KNOWN as readonly string[]).includes(id) ? (id as SuiteApp) : null;
}

function asUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** The apps in an `/api/suite/apps` answer (or its `apps` list), in the suite's order, each once. */
export function parseSuiteApps(data: unknown): SuiteLink[] {
  const list = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as { apps?: unknown }).apps) ? (data as { apps: unknown[] }).apps : [];
  const found = new Map<SuiteApp, SuiteLink>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const { id, name, url } = entry as { id?: unknown; name?: unknown; url?: unknown };
    const app = asApp(id) ?? asApp(name);
    const href = asUrl(url);
    if (!app || !href || found.has(app)) continue;
    found.set(app, { app, name: NAMES[app], url: href });
  }
  return KNOWN.filter((app) => found.has(app)).map((app) => found.get(app) as SuiteLink);
}

let cached: SuiteLink[] | null = null;
let pending: Promise<SuiteLink[]> | null = null;

/** The installed suite apps, loaded once per page with `load` (the app's own call to `/api/suite/apps`, so its sign-in goes along). An empty list until it answers, and when it fails. */
export function useSuiteApps(load: () => Promise<unknown>, enabled = true): SuiteLink[] {
  const [apps, setApps] = useState<SuiteLink[]>(cached ?? []);
  useEffect(() => {
    if (!enabled || cached) return;
    let live = true;
    pending ??= load()
      .then(parseSuiteApps)
      .catch(() => [])
      .then((found) => {
        cached = found;
        return found;
      })
      .finally(() => {
        pending = null;
      });
    void pending.then((found) => {
      if (live) setApps(found);
    });
    return () => {
      live = false;
    };
  }, [enabled, load]);
  return apps;
}

/** Forgets the loaded list (tests, and after signing out). */
export function resetSuiteApps(): void {
  cached = null;
  pending = null;
}
