/**
 * @file ai-mark-shots.ts
 * @description Draws the AI mark's examples (src/components/ui/ai/AiMark.examples.tsx) in Chromium and writes
 * screenshots: desktop light with the provenance popover open, desktop dark, phone e-ink, and phone light with the
 * bottom sheet open. Bundles the examples with esbuild (Frameer's own, through tsup), compiles the styles with Tailwind's
 * `compile` (Frameer's devDependency) and drives Chromium with Playwright from the app Frameer sits in (set
 * FRAMEER_HOST_MODULES when it is not one level up). Geist and Literata come from FRAMEER_FONTS (a folder with
 * `geist-latin-wght-normal.woff2` and `literata-latin-wght-normal.woff2`, e.g. an app's `@fontsource-variable` files);
 * without them the page falls back to system fonts. Waits on conditions, never on fixed sleeps.
 * Run: node --experimental-strip-types scripts/ai-mark-shots.ts [--out <dir>] (default .shots/, gitignored)
 * Used by: whoever changes the AI mark, to look at it in the three themes and at phone width.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = path.resolve(outAt >= 0 ? args[outAt + 1] : path.join(root, '.shots'));

const own = createRequire(path.join(root, 'package.json'));
const hostModules = process.env.FRAMEER_HOST_MODULES ?? path.resolve(root, '..', 'node_modules');
const host = createRequire(path.join(hostModules, 'noop.js'));
const load = (name: string) => {
  try {
    return own(name);
  } catch {
    return host(name);
  }
};
const { chromium } = load('playwright') as typeof import('playwright');
const esbuild = load('esbuild') as typeof import('esbuild');
const { compile } = await import('tailwindcss');

// The page: the examples on a canvas, React from Frameer's devDependencies.
const entry = `
import { createRoot } from 'react-dom/client';
import { AiMarkExamples } from './src/components/ui/ai/AiMark.examples';
createRoot(document.getElementById('root')).render(<AiMarkExamples />);
`;
const bundle = await esbuild.build({
  stdin: { contents: entry, resolveDir: root, loader: 'tsx' },
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { '@frameer': path.join(root, 'src') },
  logLevel: 'error',
});
const js = bundle.outputFiles[0].text;

// Tailwind for the classes Frameer's own parts use (FloatingSurface, IconButton), then Frameer's stylesheets.
const styles = ['tokens', 'hues', 'motion', 'parts', 'reading', 'ai'].map((n) => `@import "./src/styles/${n}.css";`).join('\n');
const compiler = await compile(`@import "tailwindcss";\n@custom-variant dark (.dark &);\n${styles}`, {
  base: root,
  loadStylesheet: async (id: string, base: string) => {
    const file = id === 'tailwindcss' ? own.resolve('tailwindcss/index.css') : path.resolve(base, id);
    return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') };
  },
});
const candidates = [...new Set(js.match(/[a-zA-Z0-9_:\-[\]().%/#,>=*@!&'"]+/g) ?? [])].flatMap((t) => t.split(/["'`]/));
const css = compiler.build(candidates);

const fontDir = process.env.FRAMEER_FONTS ?? path.resolve(root, '..', 'node_modules', '@fontsource-variable');
const font = (family: string, file: string) => {
  const at = [path.join(fontDir, file), path.join(fontDir, family.toLowerCase(), 'files', file)].find((p) => fs.existsSync(p));
  if (!at) return '';
  const data = fs.readFileSync(at).toString('base64');
  return `@font-face { font-family: '${family} Variable'; font-weight: 100 900; src: url(data:font/woff2;base64,${data}) format('woff2'); }`;
};
const fonts = font('Geist', 'geist-latin-wght-normal.woff2') + font('Literata', 'literata-latin-wght-normal.woff2');

// The e-ink theme as Lighthouse sets it (its eink.css), enough to show the mark in greyscale.
const eink = `html.theme-eink { --canvas:#fff; --paper:#fff; --paper-2:#fff; --paper-3:#fff; --ink:#000; --ink-2:#555; --ink-3:#555; --line:#000; --line-2:#000; --hover:#ededed; --shadow-card:none; --shadow-float:none; filter: grayscale(1); }
html.theme-eink .ex-card { box-shadow:none; border:1.5px solid #000; }`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${fonts}</style><style>${css}</style><style>
body { margin:0; background:var(--canvas); color:var(--ink); font-family:var(--font-sans); -webkit-font-smoothing:antialiased; }
.ex-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(380px, 1fr)); gap:20px; padding:28px; max-width:1280px; margin:0 auto; align-items:start; }
.ex-card { background:var(--paper); border-radius:var(--radius-card); box-shadow:var(--shadow-card); padding:18px 20px 20px; display:flex; flex-direction:column; gap:12px; }
.ex-title { margin:0; font:500 12px/1.3 var(--font-sans); color:var(--ink-2); }
.ex-row { display:flex; gap:12px; padding:10px; margin:0 -10px; border-radius:var(--radius-list); color:inherit; text-decoration:none; }
.ex-row:hover { background:var(--hover); }
.ex-row[data-read] .ex-headline { color:var(--ink-2); }
.ex-thumb { flex:none; width:64px; height:64px; border-radius:var(--radius-thumb); background:var(--paper-3); }
.ex-row-text { display:flex; flex-direction:column; gap:4px; min-width:0; }
.ex-meta { font-size:12px; color:var(--ink-2); }
.ex-headline { font:600 15px/1.3 var(--font-sans); color:var(--ink); }
.ex-story-title { margin:0 0 8px; font:600 20px/1.25 var(--font-reading); }
.ex-serif { margin:0 0 12px; font:400 16px/1.6 var(--font-reading); }
.ex-thread { display:flex; flex-direction:column; gap:2px; }
.ex-file, .ex-event { display:flex; gap:12px; align-items:center; }
.ex-file-icon { width:44px; height:44px; display:grid; place-items:center; border-radius:var(--radius-glyph); background:var(--paper-2); }
.ex-date { flex:none; width:48px; height:52px; display:flex; flex-direction:column; align-items:center; justify-content:center; border-radius:var(--radius-thumb); background:var(--coral-soft); color:var(--coral-ink); font-size:11px; }
.ex-date b { font-size:20px; line-height:1; }
.ex-event { align-items:flex-start; }
@media (max-width:600px) { .ex-grid { grid-template-columns:1fr; padding:12px; gap:12px; } }
${eink}
</style></head><body><div id="root"></div><script>${js}</script></body></html>`;

fs.mkdirSync(out, { recursive: true });
const html = path.join(out, 'ai-mark.html');
fs.writeFileSync(html, page);

const browser = await chromium.launch();
type Shot = { name: string; width: number; height: number; theme: '' | 'dark' | 'theme-eink'; open?: boolean };
const shots: Shot[] = [
  { name: 'desktop-light-popover', width: 1280, height: 900, theme: '', open: true },
  { name: 'desktop-dark', width: 1280, height: 900, theme: 'dark' },
  { name: 'phone-eink', width: 390, height: 844, theme: 'theme-eink' },
  { name: 'phone-light-sheet', width: 390, height: 844, theme: '', open: true },
];
for (const s of shots) {
  const tab = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2 });
  await tab.goto(`file://${html}`);
  if (s.theme) await tab.evaluate((c) => document.documentElement.classList.add(c), s.theme);
  await tab.waitForSelector('[data-gist-done]');
  await tab.evaluate(() => document.fonts.ready);
  if (s.open) {
    await tab.getByRole('button', { name: /^AI summary\. About this text/ }).click();
    await tab.getByRole('dialog').waitFor();
  }
  const file = path.join(out, `ai-mark-${s.name}.png`);
  await tab.screenshot({ path: file, fullPage: !s.open, animations: 'disabled' });
  console.log(file);
  await tab.close();
}
await browser.close();
