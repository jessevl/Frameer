/**
 * @file bundleGuard.ts
 * @description A Vite plugin that keeps a small entry small: it walks the chunks one entry (a public page such as `share.html`) loads with its first paint, that is its static imports only, and fails the production build when one of them holds a module the app names as forbidden (the app shell, the editor, the sync engine). Lazy imports are not walked: what the page opens on demand is a lazy chunk of its own. The walk, `findForbidden`, is pure, so an app tests its own list with it.
 * Like `lazyLucideCatalogue`, it declares the few parts of Vite's plugin API it uses, so Frameer needs no dependency on Vite; the result is accepted in an app's `plugins` array.
 * @app SHARED - Generic: the entry, the forbidden modules and the messages are the app's.
 * Used by: an app's vite.config.ts (Drift's public share page).
 */

/** The part of a Rollup chunk the walk reads. */
export interface ChunkInfo {
  fileName: string;
  imports: string[];
  dynamicImports: string[];
  moduleIds: string[];
  /** The entry module of an entry chunk. */
  entry?: string | null | undefined;
}

/** Every forbidden module in the static closure of the chunks whose entry matches `entryPattern`, as `chunk: module` lines. Dynamic imports are not followed. */
export function findForbidden(chunks: readonly ChunkInfo[], entryPattern: RegExp, forbidden: readonly RegExp[]): string[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const start = chunks.filter((chunk) => chunk.entry && entryPattern.test(chunk.entry));
  const seen = new Set<string>();
  const problems: string[] = [];
  const visit = (chunk: ChunkInfo | undefined) => {
    if (!chunk || seen.has(chunk.fileName)) return;
    seen.add(chunk.fileName);
    for (const id of chunk.moduleIds) {
      if (forbidden.some((pattern) => pattern.test(id))) problems.push(`${chunk.fileName}: ${id}`);
    }
    for (const next of chunk.imports) visit(byName.get(next));
  };
  start.forEach(visit);
  return problems;
}

export interface EntryBundleGuardOptions {
  /** Matches the guarded entry chunk's entry (under Vite 8 the HTML file, e.g. `/share\.html$/`). */
  entry: RegExp;
  /** Module paths the entry's first paint must never contain. */
  forbidden: readonly RegExp[];
  /** The plugin's name in Vite's logs. Default `frameer:entry-bundle-guard`. */
  name?: string;
  /**
   * The app's main entry. A build that has it but not the guarded entry fails (the guarded entry was dropped, so it cannot be checked); a build with neither
   * (a service worker built separately with the same plugins) is left alone. Default `/index\.html$/`.
   */
  mainEntry?: RegExp;
  /** The error when the guarded entry is missing. */
  missingMessage?: string;
  /** The start of the error when a forbidden module is reached; the `chunk: module` lines follow. */
  reachedMessage?: string;
}

/** What the plugin calls on Rollup's plugin context. */
interface PluginContext {
  error(message: string): never;
}

/** The parts of Rollup's output bundle the plugin reads. */
type OutputItem = { type: 'chunk'; fileName: string; imports: string[]; dynamicImports: string[]; modules: Record<string, unknown>; facadeModuleId: string | null } | { type: 'asset' };

export interface EntryBundleGuardPlugin {
  name: string;
  apply: 'build';
  generateBundle(this: PluginContext, options: unknown, bundle: Record<string, OutputItem>): void;
}

/** Fails the production build when the guarded entry's static imports reach a forbidden module. */
export function entryBundleGuard({
  entry,
  forbidden,
  name = 'frameer:entry-bundle-guard',
  mainEntry = /index\.html$/,
  missingMessage = `The guarded entry (${entry.source}) is not in the build, so its contents cannot be checked.`,
  reachedMessage = `The entry ${entry.source} must not load these modules at start, but its static imports reach`,
}: EntryBundleGuardOptions): EntryBundleGuardPlugin {
  return {
    name,
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks: ChunkInfo[] = [];
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        chunks.push({ fileName: output.fileName, imports: output.imports, dynamicImports: output.dynamicImports, moduleIds: Object.keys(output.modules), entry: output.facadeModuleId });
      }
      // A service worker built separately with the same plugins has no HTML entries (under Vite 8 an entry chunk's
      // facadeModuleId is its HTML file, not the script behind it).
      if (!chunks.some((chunk) => chunk.entry && entry.test(chunk.entry))) {
        if (chunks.some((chunk) => chunk.entry && mainEntry.test(chunk.entry))) this.error(missingMessage);
        return;
      }
      const problems = findForbidden(chunks, entry, forbidden);
      if (problems.length > 0) this.error(`${reachedMessage}:\n  ${problems.join('\n  ')}`);
    },
  };
}
