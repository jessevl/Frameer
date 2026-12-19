/**
 * @file bundleGuard.test.ts
 * @description Tests the entry bundle check with Drift's public share page list: a clean closure passes, and the editor, Excalidraw, the sync engine and the app shell are found through static imports, and not when they sit behind a lazy import or in a chunk the public entry cannot reach. Then the plugin: its messages (default and the app's), a missing guarded entry, and a separate build with no HTML entry.
 */
import { describe, expect, it } from 'vitest';
import { entryBundleGuard, findForbidden as findIn, type ChunkInfo } from './bundleGuard';

/** An example list: what a public page must not pull in. */
const FORBIDDEN: readonly RegExp[] = [
  /[\\/]node_modules[\\/]@yoopta[\\/]/,
  /[\\/]node_modules[\\/]slate(-react|-history|-dom)?[\\/]/,
  /[\\/]node_modules[\\/]@excalidraw[\\/]/,
  /[\\/]node_modules[\\/]pocketbase[\\/]/,
  /[\\/]node_modules[\\/]@tanstack[\\/]react-router[\\/]/,
  /[\\/]src[\\/]editor[\\/]/,
  /[\\/]src[\\/]sync[\\/]/,
  /[\\/]src[\\/]app[\\/](?!DriftMark)/,
  /[\\/]src[\\/]features[\\/]/,
  /[\\/]src[\\/]api[\\/]client/,
];
const findForbidden = (chunks: readonly ChunkInfo[], pattern: RegExp) => findIn(chunks, pattern, FORBIDDEN);

const entry = /share\.html$/;

function chunk(fileName: string, moduleIds: string[], imports: string[] = [], dynamicImports: string[] = [], isEntry = false): ChunkInfo {
  return { fileName, moduleIds, imports, dynamicImports, entry: isEntry ? '/repo/frontend/share.html' : null };
}

describe('findForbidden', () => {
  it('passes a bundle of react, the share page and the viewers', () => {
    const chunks = [
      chunk('share.js', ['/repo/frontend/src/share/ShareApp.tsx', '/repo/frontend/src/app/DriftMark.tsx'], ['react.js'], ['pdf.js'], true),
      chunk('react.js', ['/repo/frontend/node_modules/react/index.js']),
      chunk('pdf.js', ['/repo/frontend/node_modules/pdfjs-dist/build/pdf.mjs']),
    ];
    expect(findForbidden(chunks, entry)).toEqual([]);
  });

  it('finds the editor through static imports and ignores what only a lazy import reaches', () => {
    const chunks = [
      chunk('share.js', ['/repo/frontend/src/share/ShareApp.tsx'], ['vendor.js'], ['whiteboard.js'], true),
      chunk('vendor.js', ['/repo/frontend/node_modules/@yoopta/editor/dist/index.js', '/repo/frontend/src/editor/Editor.tsx']),
      chunk('whiteboard.js', ['/repo/frontend/node_modules/@excalidraw/excalidraw/index.js']),
    ];
    expect(findForbidden(chunks, entry)).toEqual([
      'vendor.js: /repo/frontend/node_modules/@yoopta/editor/dist/index.js',
      'vendor.js: /repo/frontend/src/editor/Editor.tsx',
    ]);
  });

  it('fails a static import of the sync engine, PocketBase, Excalidraw or the editor, however deep', () => {
    const chunks = [
      chunk('share.js', ['/repo/frontend/src/share/ShareApp.tsx'], ['a.js'], [], true),
      chunk('a.js', ['/repo/frontend/src/lib/x.ts'], ['b.js']),
      chunk('b.js', ['/repo/frontend/src/sync/engine/engine.ts', '/repo/frontend/node_modules/pocketbase/dist/pocketbase.es.mjs', '/repo/frontend/node_modules/@excalidraw/excalidraw/index.js']),
    ];
    expect(findForbidden(chunks, entry)).toHaveLength(3);
  });

  it('does not fail a lazy slot that reaches the editor', () => {
    const chunks = [
      chunk('share.js', ['/repo/frontend/src/share/ShareApp.tsx'], [], ['pageView.js'], true),
      chunk('pageView.js', ['/repo/frontend/src/editor/Editor.tsx']),
    ];
    expect(findForbidden(chunks, entry)).toEqual([]);
  });

  it('finds the app shell and the PocketBase client, but not the Drift mark', () => {
    const chunks = [
      chunk('share.js', ['/repo/frontend/src/app/DriftMark.tsx', '/repo/frontend/src/app/shell/Rail.tsx', '/repo/frontend/src/api/client.ts', '/repo/frontend/node_modules/pocketbase/dist/pocketbase.es.mjs'], [], [], true),
    ];
    expect(findForbidden(chunks, entry)).toHaveLength(3);
  });

  it('ignores chunks the public entry cannot reach (the app has its own bundle)', () => {
    const chunks = [chunk('share.js', ['/repo/frontend/src/share/ShareApp.tsx'], [], [], true), chunk('app.js', ['/repo/frontend/src/editor/Editor.tsx'])];
    expect(findForbidden(chunks, entry)).toEqual([]);
  });
});

type Item = Parameters<ReturnType<typeof entryBundleGuard>['generateBundle']>[1][string];

function bundle(...chunks: Array<{ fileName: string; modules: string[]; imports?: string[]; entry?: string | null }>): Record<string, Item> {
  const out: Record<string, Item> = { 'style.css': { type: 'asset' } };
  for (const c of chunks) out[c.fileName] = { type: 'chunk', fileName: c.fileName, imports: c.imports ?? [], dynamicImports: [], modules: Object.fromEntries(c.modules.map((m) => [m, {}])), facadeModuleId: c.entry ?? null };
  return out;
}

function run(plugin: ReturnType<typeof entryBundleGuard>, items: Record<string, Item>): string | null {
  let message: string | null = null;
  const context = {
    error(text: string): never {
      message = text;
      throw new Error(text);
    },
  };
  try {
    plugin.generateBundle.call(context, {}, items);
  } catch {
    // The message is kept.
  }
  return message;
}

describe('entryBundleGuard', () => {
  const drift = entryBundleGuard({
    name: 'drift-public-bundle-guard',
    entry,
    forbidden: FORBIDDEN,
    missingMessage: 'The public share entry (share.html) is not in the build, so its contents cannot be checked.',
    reachedMessage: 'The public share page must not load the app, the editor, Excalidraw or the sync engine at start, but its static imports reach',
  });

  it('is a build-only plugin with the app’s name', () => {
    expect(drift.name).toBe('drift-public-bundle-guard');
    expect(drift.apply).toBe('build');
    expect(entryBundleGuard({ entry, forbidden: [] }).name).toBe('frameer:entry-bundle-guard');
  });

  it('passes a clean build', () => {
    expect(run(drift, bundle({ fileName: 'share.js', modules: ['/r/src/share/ShareApp.tsx'], entry: '/r/share.html' }, { fileName: 'app.js', modules: ['/r/src/editor/Editor.tsx'], entry: '/r/index.html' }))).toBeNull();
  });

  it('fails with the app’s words and every reached module', () => {
    const message = run(drift, bundle({ fileName: 'share.js', modules: ['/r/src/share/ShareApp.tsx'], imports: ['b.js'], entry: '/r/share.html' }, { fileName: 'b.js', modules: ['/r/src/sync/engine.ts', '/r/src/editor/Editor.tsx'] }));
    expect(message).toBe('The public share page must not load the app, the editor, Excalidraw or the sync engine at start, but its static imports reach:\n  b.js: /r/src/sync/engine.ts\n  b.js: /r/src/editor/Editor.tsx');
  });

  it('fails when the app’s entry is built but the guarded one is not', () => {
    expect(run(drift, bundle({ fileName: 'app.js', modules: ['/r/src/main.tsx'], entry: '/r/index.html' }))).toBe('The public share entry (share.html) is not in the build, so its contents cannot be checked.');
  });

  it('leaves a build without HTML entries alone (the service worker)', () => {
    expect(run(drift, bundle({ fileName: 'sw.js', modules: ['/r/src/sync/x.ts'], entry: '/r/src/sw/sw.ts' }))).toBeNull();
  });

  it('has plain default messages and a configurable main entry', () => {
    const guard = entryBundleGuard({ entry: /public\.html$/, forbidden: [/secret/], mainEntry: /app\.html$/ });
    expect(run(guard, bundle({ fileName: 'p.js', modules: ['/r/secret.ts'], entry: '/r/public.html' }))).toBe('The entry public\\.html$ must not load these modules at start, but its static imports reach:\n  p.js: /r/secret.ts');
    expect(run(guard, bundle({ fileName: 'a.js', modules: [], entry: '/r/app.html' }))).toBe('The guarded entry (public\\.html$) is not in the build, so its contents cannot be checked.');
    expect(run(guard, bundle({ fileName: 'a.js', modules: [], entry: '/r/index.html' }))).toBeNull();
  });
});
