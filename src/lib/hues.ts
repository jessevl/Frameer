/**
 * @file hues.ts
 * @description The ten named hues (Gray, Brown, Orange, Yellow, Green, Teal, Blue, Purple, Pink, Red) that every surface where people color something uses: folder and item colors, tags, base options, whiteboard fills, page highlights, table tints and chart series. Each hue has four steps (fill, stroke, text on fill, highlighter) in light and dark. The values live in `styles/hues.css` as `--hue-<name>-<step>`; this table mirrors them for code that needs numbers (contrast, nearest-hue mapping, picture colours, Excalidraw element values) and hues.test.ts keeps both in sync.
 * Coral is never a hue: it marks actions and selection only.
 *
 * Stored colors are hue names. `toHue` reads anything older (a hex value, a legacy palette name, an editor color name) and returns the nearest hue, so nothing is migrated destructively.
 * Used by: Avatar, the `choices` menu item, the clay pictures' hues (`clay/clayHue`), and the apps' tags, options, color pickers, palettes and charts.
 */
import type { CSSProperties } from 'react';

export const HUE_NAMES = ['gray', 'brown', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'red'] as const;
export type HueName = (typeof HUE_NAMES)[number];

export type HueStep = 'fill' | 'stroke' | 'ink' | 'mark';

export interface HueSteps {
  /** The soft background of a chip, a cell or a shape. */
  fill: string;
  /** The line, dot or glyph color. */
  stroke: string;
  /** Text on the fill (4.5:1 or better). */
  ink: string;
  /** The translucent highlighter, so text keeps full contrast. */
  mark: string;
}

export interface Hue {
  name: HueName;
  label: string;
  light: HueSteps;
  dark: HueSteps;
}

/** The dark highlighter is the light one, which already is translucent. */
const row = (name: HueName, label: string, l: [string, string, string, string], d: [string, string, string]): Hue => ({
  name,
  label,
  light: { fill: l[0], stroke: l[1], ink: l[2], mark: l[3] },
  dark: { fill: d[0], stroke: d[1], ink: d[2], mark: l[3] },
});

export const HUES: readonly Hue[] = [
  row('gray', 'Gray', ['#EFEDEA', '#8C857D', '#4A4540', 'rgba(140,133,125,.24)'], ['#2A2725', '#A59E96', '#D8D2CB']),
  row('brown', 'Brown', ['#F2E6DC', '#A0714F', '#6B4426', 'rgba(160,113,79,.24)'], ['#33281F', '#C29372', '#E9CDB6']),
  row('orange', 'Orange', ['#FCE6D3', '#D9772B', '#8A4310', 'rgba(240,140,60,.28)'], ['#3A2618', '#EE9A55', '#F8CDA6']),
  row('yellow', 'Yellow', ['#FBF0C4', '#C99A06', '#6E5300', 'rgba(250,214,60,.42)'], ['#3A3216', '#E3BE3C', '#F4E3A3']),
  row('green', 'Green', ['#DDF0E1', '#3E9A5B', '#1E5E33', 'rgba(90,200,120,.28)'], ['#1D3224', '#6CC48A', '#BFE7CB']),
  row('teal', 'Teal', ['#D6EFEE', '#2A9690', '#135955', 'rgba(60,190,185,.26)'], ['#173332', '#5CC2BB', '#B7E8E4']),
  row('blue', 'Blue', ['#DCE8F7', '#3F7FD1', '#1D4E8F', 'rgba(80,150,240,.24)'], ['#1C2A3D', '#78A9EE', '#C3D8F7']),
  row('purple', 'Purple', ['#E7E1F7', '#7F62D1', '#4A3290', 'rgba(140,110,230,.22)'], ['#2A2340', '#A68DF0', '#D8CCF8']),
  row('pink', 'Pink', ['#F8DFEA', '#CF5C8E', '#8A2654', 'rgba(240,120,170,.24)'], ['#3A2030', '#EC8DB6', '#F6CCDD']),
  row('red', 'Red', ['#F9DEDB', '#CC4B3E', '#8C2219', 'rgba(235,90,75,.22)'], ['#3B1F1C', '#EE8378', '#F7C7C1']),
];

const BY_NAME = new Map<string, Hue>(HUES.map((h) => [h.name, h]));

export function isHueName(value: string): value is HueName {
  return BY_NAME.has(value);
}

/** Names older code stored (the eight tag palettes and the editor's Title Case names). */
const LEGACY_NAMES: Record<string, HueName> = { amber: 'yellow', violet: 'purple', slate: 'gray', sky: 'blue', default: 'gray' };

/** The ten hues as swatches for Frameer's `ColorPicker`: the value is the hue name, the colors follow the theme. */
export const HUE_OPTIONS = HUES.map((h) => ({ value: h.name as string, label: h.label, fill: `var(--hue-${h.name}-fill)`, stroke: `var(--hue-${h.name}-stroke)` }));

/** The CSS variable reference of one step of a hue; it follows the theme by itself. */
export function hueVar(name: HueName, step: HueStep): string {
  return `var(--hue-${name}-${step})`;
}

/** Chip colors: the fill as background, the ink as text. */
export function hueChipStyle(name: HueName): CSSProperties {
  return { background: hueVar(name, 'fill'), color: hueVar(name, 'ink') };
}

function parseColor(value: string): [number, number, number] | null {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1] ?? '';
    const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

const STROKES = HUES.map((h) => ({ name: h.name, rgb: parseColor(h.light.stroke) ?? [0, 0, 0] }));
const FILLS = HUES.map((h) => ({ name: h.name, rgb: parseColor(h.light.fill) ?? [0, 0, 0] }));

function nearest(rgb: [number, number, number]): HueName {
  let best: HueName = 'gray';
  let bestDistance = Infinity;
  for (const table of [STROKES, FILLS]) {
    for (const entry of table) {
      const d = (entry.rgb[0] - rgb[0]) ** 2 + (entry.rgb[1] - rgb[1]) ** 2 + (entry.rgb[2] - rgb[2]) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = entry.name;
      }
    }
  }
  return best;
}

/** Whether the color is nearly colorless (white, black, greys), which reads as Gray whatever its tint. */
function isNeutral([r, g, b]: [number, number, number]): boolean {
  return Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/**
 * The hue a stored color stands for: a hue name as is, a legacy palette or editor name by table, any other CSS color
 * (hex or rgb) by the nearest hue. Empty or unreadable values give null (no color).
 */
export function toHue(stored: string | null | undefined): HueName | null {
  if (!stored) return null;
  const key = stored.trim().toLowerCase();
  if (isHueName(key)) return key;
  const legacy = LEGACY_NAMES[key];
  if (legacy) return legacy;
  const rgb = parseColor(key);
  if (!rgb) return null;
  return isNeutral(rgb) ? 'gray' : nearest(rgb);
}

/** The hue at a position in the fixed order, wrapping; for series and new options. */
export function hueAt(index: number): HueName {
  return HUE_NAMES[((index % HUE_NAMES.length) + HUE_NAMES.length) % HUE_NAMES.length] ?? 'gray';
}

/** The hue a new option takes: the next one in the fixed order after those already used, never a random one. */
export function nextHue(used: readonly (string | null | undefined)[]): HueName {
  return hueAt(used.filter(Boolean).length);
}

/** The stroke color of a stored value as a CSS reference, for glyphs and dots; undefined when there is no color. */
export function strokeOf(stored: string | null | undefined): string | undefined {
  const hue = toHue(stored);
  return hue ? hueVar(hue, 'stroke') : undefined;
}

/** WCAG relative luminance contrast of two #rrggbb colors. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const rgb = parseColor(hex) ?? [0, 0, 0];
    const [r, g, bl] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (bl ?? 0);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
