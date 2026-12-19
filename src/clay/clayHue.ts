/**
 * @file clayHue.ts
 * @description The ten hues as a clay picture colours them: `fill` is the tile behind a thing, `stroke` the hue's line, `mid` the thing's own colour (the stroke pulled toward the clay greys so it stays calm) and `soft` a tint between fill and stroke. From the hue table (`lib/hues`), the theme picked by the palette, or from the `--hue-*` tokens where a picture reads them. A flat picture (e-ink) gets the clay greys instead.
 * Used by: the apps' clay scenes.
 */
import { mix } from '../icons/palette';
import { HUES, HUE_NAMES, type HueName } from '../lib/hues';
import type { ClayPalette } from './clay';

/** A hue's colours in a picture. */
export interface ClayHue {
  fill: string;
  stroke: string;
  mid: string;
  soft: string;
}

/** A hue's picture colours from its fill and stroke. */
export function clayHueTone(fill: string, stroke: string, pal: ClayPalette): ClayHue {
  return { fill, stroke, mid: mix(stroke, pal.g[3], pal.dark ? 0.25 : 0.3), soft: mix(fill, stroke, 0.28) };
}

/** A hue for a picture from the hue table, light or dark as the palette is. With `flat` (e-ink) the clay greys stand in for it, so the picture stays grey. */
export function clayHue(name: HueName, pal: ClayPalette, flat = false): ClayHue {
  const G = pal.g;
  if (flat) return { fill: G[0], stroke: G[6], mid: G[4], soft: G[2] };
  const hue = HUES.find((h) => h.name === name) ?? HUES[0];
  const steps = pal.dark ? hue?.dark : hue?.light;
  return clayHueTone(steps?.fill ?? G[1], steps?.stroke ?? G[5], pal);
}

/** All ten hues from `--hue-<name>-fill` and `-stroke`; `read` is the token lookup (computed style in the app, a map in tests). Give it full `#RRGGBB` values (`longHex`): the mixing is hex-only. */
export function clayHuesFrom(read: (name: string) => string, pal: ClayPalette): Record<HueName, ClayHue> {
  const out = {} as Record<HueName, ClayHue>;
  for (const name of HUE_NAMES) out[name] = clayHueTone(read(`--hue-${name}-fill`), read(`--hue-${name}-stroke`), pal);
  return out;
}
