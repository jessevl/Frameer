/**
 * @file draw.ts
 * @description Small drawing helpers clay scenes share: a dot, a candle flame and the steam off a cup, the dusk laid over a finished picture in the evening and at night, and a flat clay (no shadows) for a picture drawn flat, as on e-ink. With `flat` the flame is plain paper white with a dark outline; with `hideWhenStill` the steam is left out of a still frame (t 0).
 * Used by: the apps' clay scenes.
 */
import { mix } from '../icons/palette';
import { Clay, phaseOf, type ClayPalette } from './clay';

export function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

/** A teardrop flame with a light core, h pixels tall, standing on (x, y); it flickers with t (still at 0). With `flat` it is plain white with an outline and never flickers. */
export function flame(c: CanvasRenderingContext2D, x: number, y: number, h: number, t: number, pal: ClayPalette, flat = false): void {
  const w = h * 0.42;
  c.save();
  c.translate(x, y);
  if (flat) {
    c.beginPath();
    c.moveTo(0, -h);
    c.bezierCurveTo(w, -h * 0.4, w, 0, 0, 0);
    c.bezierCurveTo(-w, 0, -w, -h * 0.4, 0, -h);
    c.fillStyle = pal.g[0];
    c.fill();
    c.strokeStyle = pal.g[8];
    c.lineWidth = 1.2;
    c.stroke();
    c.restore();
    return;
  }
  const f = t ? Math.sin(t / 130) * 0.08 + Math.sin(t / 47) * 0.04 : 0;
  c.rotate(f * 0.6);
  c.beginPath();
  c.moveTo(0, -h * (1 + f));
  c.bezierCurveTo(w, -h * 0.4, w, 0, 0, 0);
  c.bezierCurveTo(-w, 0, -w, -h * 0.4, 0, -h * (1 + f));
  c.fillStyle = pal.coral;
  c.fill();
  c.beginPath();
  c.moveTo(0, -h * 0.55);
  c.bezierCurveTo(w * 0.45, -h * 0.25, w * 0.45, 0, 0, -1);
  c.bezierCurveTo(-w * 0.45, 0, -w * 0.45, -h * 0.25, 0, -h * 0.55);
  c.fillStyle = mix(pal.coralLight, '#FFFFFF', 0.6);
  c.fill();
  c.restore();
}

export interface SteamOptions {
  /** Leave the steam out of a still frame (t 0), as Lighthouse does; by default a still frame shows it at rest (Drift). */
  hideWhenStill?: boolean;
}

/** Two wisps of steam rising from (x, y, z); they sway with t. */
export function steam(K: Clay, x: number, y: number, z: number, t: number, o: SteamOptions = {}): void {
  if (o.hideWhenStill && !t) return;
  const [sx, sy] = K.p(x, y, z);
  const c = K.c;
  const tt = t / 1000;
  c.strokeStyle = K.pal.g[4];
  c.lineWidth = 1.3;
  c.globalAlpha = 0.7;
  for (let k = 0; k < 2; k++) {
    c.beginPath();
    for (let i = 0; i < 9; i++) {
      const px = sx - 3 + k * 6 + Math.sin(i * 0.8 + tt * 1.8 + k) * 2.2;
      const py = sy - 2 - i * 2.6;
      if (i) c.lineTo(px, py);
      else c.moveTo(px, py);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** The late parts of the day, when a picture is dimmed; null by day. */
export type Late = 'evening' | 'night' | null;

/** `evening` or `night` for an hour; null by day. */
export function lateOf(hour: number): Late {
  const ph = phaseOf(hour);
  return ph === 'evening' || ph === 'night' ? ph : null;
}

export interface DuskOptions {
  /** How strong the night tint is on light and on dark paper. Default Yard's, 0.34 and 0.28; Lighthouse's is 0.32 and 0.25. */
  nightAlpha?: { light: number; dark: number };
}

/** Dusk over a finished picture: a tint laid only where something is already drawn (so a lamp drawn afterwards stays bright), lighter on dark paper. Nothing by day. */
export function dusk(c: CanvasRenderingContext2D, late: Late, dark: boolean, { nightAlpha = { light: 0.34, dark: 0.28 } }: DuskOptions = {}): void {
  if (!late) return;
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = late === 'night' ? `rgba(30,36,60,${dark ? nightAlpha.dark : nightAlpha.light})` : `rgba(70,50,60,${dark ? 0.12 : 0.16})`;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
}

/** The clay kit without its shadows, for a picture drawn flat (e-ink: flat greys, no gradients under things). */
export class FlatClay extends Clay {
  override shadow(): this {
    return this;
  }
}

/** The drawing surface at an origin and scale: the clay kit, or its shadowless form when `flat`. */
export function clayFor(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, pal: ClayPalette, flat = false): Clay {
  return flat ? new FlatClay(ctx, ox, oy, s, pal) : new Clay(ctx, ox, oy, s, pal);
}
