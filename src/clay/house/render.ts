/**
 * @file render.ts
 * @description Render modes: one scene, drawn differently by the engine itself, the scene untouched. `clay` is the engine as
 * it always drew (unchanged byte for byte); `etch` adds hairlines on every edge and hatching on the shaded side faces;
 * `flat` paints one colour per face with no highlights, patterns or small things; `pixel` draws on pixel art's 2:1 grid at
 * the art's own resolution and snaps every pixel to the colours the scene used, so edges are hard 1-pixel steps; `cutout`
 * lays each queued object down as a paper piece with a die-cut border and a drop shadow. A mode sets how gradients are
 * painted (smooth, cel bands, flat, or pushed), ink lines and hatching on opaque fills, whether blurred shadows stay soft,
 * the projection, and a few finish settings. It works by wrapping the stage's 2D context, so the object library needs no
 * change.
 * Used by: styles.ts (`makeStyle` attaches a mode), stage.ts (wraps its context, sets the projection, lays cut-outs),
 * closeup.ts and house.ts (`PictureOptions.render`, the pixel snap).
 */
import { longHex } from '../../icons/palette';
import type { Finish } from './styles';

export type RenderName = 'clay' | 'etch' | 'flat' | 'pixel' | 'cutout';

/** The suite draws its clay pictures in `etch` (owner, 2026-12-01); `clay` is the engine as it drew before. */
export const DEFAULT_RENDER: RenderName = 'etch';

/** The modes a plain picture (`ClayCanvas`, drawn straight on its canvas) can take: pixel art and cut-outs need the house engine. */
export type CanvasRenderName = 'clay' | 'etch' | 'flat';

/** The scale the line and hatch widths of a plain picture are set at (the house engine passes its own). */
export const CANVAS_RENDER_SCALE = 56;

export interface Render {
  name: RenderName;
  /** What a gradient becomes: as drawn, hard cel bands, one flat colour, or its contrast pushed by `boost`. */
  grad: 'smooth' | 'bands' | 'flat' | 'boost';
  boost?: number;
  /** Soft highlights (a gradient that fades to transparent) kept; off leaves only the solid colours. */
  highlights: boolean;
  /** An ink line around every opaque fill: width in units of the scale (s / 40), and how dark (0 = the fill's colour, 1 = ink). */
  ink?: { w: number; dark: number };
  /** Hatching on shaded fills, 0 to 1. */
  hatch?: number;
  /** Blurred shadows stay blurred; off makes them hard-edged. */
  blur: boolean;
  /** Screen x per plan unit: cos 30° (true isometric) or 1 (the 2:1 grid of pixel art). */
  kx: number;
  /** Pixel art: drawn at its own resolution, every pixel snapped to the scene's colours. */
  pixel?: boolean;
  /** Paper cut-out: each queued object on its own layer, with a paper border and a drop shadow. */
  cutout?: boolean;
  /** Finish settings the mode overrides. */
  finish?: Partial<Finish>;
}

const C30 = Math.cos(Math.PI / 6);

export const RENDERS: Readonly<Record<RenderName, Readonly<Render>>> = {
  /** As today. */
  clay: { name: 'clay', grad: 'smooth', highlights: true, blur: true, kx: C30 },
  /** More detailed: hairlines on every edge and hatching on every shaded face, an engraving's texture. */
  etch: { name: 'etch', grad: 'boost', boost: 1.2, highlights: true, ink: { w: 0.45, dark: 0.5 }, hatch: 0.55, blur: true, kx: C30, finish: { grain: 0.06, edge: 1.2 } },
  /** More simple: flat colours, no small things, no patterns, rounder, quiet shadows. */
  flat: { name: 'flat', grad: 'flat', highlights: false, blur: false, kx: C30, finish: { plain: true, sparse: true, edge: 0.3, grain: 0, round: 1.8 } },
  /** Isometric pixel art: the 2:1 grid, cel bands, hard shadows, every pixel one of the scene's colours. */
  pixel: { name: 'pixel', grad: 'bands', highlights: true, blur: false, kx: 1, pixel: true, finish: { grain: 0, sparse: 'half' } },
  /** Stylistic: every object a flat paper piece with a white die-cut border and a drop shadow, on paper grain. */
  cutout: { name: 'cutout', grad: 'bands', highlights: false, blur: true, kx: C30, cutout: true, finish: { grain: 0.05, edge: 0.4, sparse: 'half', round: 1.4 } },
};

type RGBA = [number, number, number, number];

let scratch: CanvasRenderingContext2D | null = null;
/** Any CSS colour as RGBA (0-255, alpha 0-1), through a 1 x 1 canvas so every form the code uses is understood. */
export function rgbaOf(col: string): RGBA {
  const m = /^#([0-9a-f]{6})$/i.exec(longHex(col));
  if (m) {
    const n = parseInt(m[1] ?? '0', 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const r = /^rgba?\(([^)]+)\)/.exec(col);
  if (r) {
    const p = (r[1] ?? '').split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
  }
  if (!scratch && typeof document !== 'undefined') scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) return [0, 0, 0, 1];
  scratch.fillStyle = '#000';
  scratch.fillStyle = col;
  const v = String(scratch.fillStyle);
  return v === col ? [0, 0, 0, 1] : rgbaOf(v);
}

const css = (c: RGBA) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${c[3]})`;
const mixC = (a: RGBA, b: RGBA, t: number): RGBA => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
const INK: RGBA = [42, 30, 26, 1];
const clamp = (v: number) => Math.max(0, Math.min(255, v));

interface GradRec {
  kind: 'createLinearGradient' | 'createRadialGradient';
  args: number[];
  stops: [number, string][];
}

const wrapped = new WeakSet<object>();

/** The stage's context in a render mode: gradients, fills, strokes and filters changed as the mode says. */
export function renderContext(c: CanvasRenderingContext2D, r: Render, s: number): CanvasRenderingContext2D {
  if (r.name === 'clay' || wrapped.has(c)) return c;
  const recs = new WeakMap<object, GradRec>();
  // the colours of the last opaque fill, so the engine's seam strokes (a fill's own colour, to close hairline gaps) are
  // left out where an ink line is drawn instead
  let fillKeys = new Set<string>();
  let fillCol: RGBA | null = null;
  /** The last fill was a shaded (gradient) face: a side, not a top. */
  let shaded = false;
  let hatchPat: CanvasPattern | null = null;
  let crossPat: CanvasPattern | null = null;
  const unit = s / 40;
  const used = new Set<string>();

  const realize = (t: CanvasRenderingContext2D, g: GradRec): CanvasGradient | string | null => {
    const stops = g.stops.map(([o, col]) => [o, rgbaOf(col)] as [number, RGBA]).sort((a, b) => a[0] - b[0]);
    if (!stops.length) return null;
    const fades = stops.some(([, q]) => q[3] < 0.05) && stops.some(([, q]) => q[3] > 0.05);
    if (fades && !r.highlights) return 'rgba(0,0,0,0)';
    if (r.grad === 'flat') {
      const at = stops[Math.min(stops.length - 1, Math.floor(stops.length * 0.4))]![1];
      return fades ? 'rgba(0,0,0,0)' : css(at);
    }
    const out = (t[g.kind] as (...a: number[]) => CanvasGradient)(...g.args);
    if (r.grad === 'boost') {
      const mean = stops.reduce<RGBA>((m, [, q]) => [m[0] + q[0] / stops.length, m[1] + q[1] / stops.length, m[2] + q[2] / stops.length, 1], [0, 0, 0, 1]);
      const k = r.boost ?? 2;
      for (const [o, q] of stops) out.addColorStop(o, css([clamp(mean[0] + (q[0] - mean[0]) * k), clamp(mean[1] + (q[1] - mean[1]) * k), clamp(mean[2] + (q[2] - mean[2]) * k), q[3]]));
      return out;
    }
    // bands: each stop's colour holds until halfway to the next, so a cylinder gets two or three cel steps and a soft
    // highlight a hard-edged spot
    if (fades) {
      const lit = stops.find(([, q]) => q[3] > 0.05)![1];
      const edge = stops.find(([, q]) => q[3] < 0.05)![0];
      const cut = Math.max(0.05, edge * (r.pixel ? 0.3 : 0.4));
      const a = Math.min(1, lit[3] * (r.pixel ? 0.55 : 0.75));
      out.addColorStop(0, css([lit[0], lit[1], lit[2], a]));
      out.addColorStop(cut, css([lit[0], lit[1], lit[2], a]));
      out.addColorStop(Math.min(1, cut + 0.001), 'rgba(0,0,0,0)');
      return out;
    }
    const [first, second] = stops;
    if (stops.length === 2 && first && second && Math.abs(first[1][0] - second[1][0]) + Math.abs(first[1][1] - second[1][1]) < 40) return css(first[1]);
    stops.forEach(([o, q], i) => {
      const prev = stops[i - 1];
      const next = stops[i + 1];
      const lo = prev ? (prev[0] + o) / 2 : 0;
      const hi = next ? (o + next[0]) / 2 : 1;
      out.addColorStop(lo, css(q));
      out.addColorStop(Math.max(lo, hi - 0.0001), css(q));
    });
    return out;
  };

  const pattern = (t: CanvasRenderingContext2D, cross: boolean): CanvasPattern | null => {
    if (typeof document === 'undefined') return null;
    const n = Math.max(4, Math.round(unit * 1.6));
    const tile = document.createElement('canvas');
    tile.width = tile.height = n;
    const q = tile.getContext('2d');
    if (!q) return null;
    q.strokeStyle = 'rgba(40,28,22,1)';
    q.lineWidth = Math.max(0.7, n / 7);
    q.beginPath();
    q.moveTo(0, n);
    q.lineTo(n, 0);
    q.moveTo(-1, 1);
    q.lineTo(1, -1);
    q.moveTo(n - 1, n + 1);
    q.lineTo(n + 1, n - 1);
    if (cross) {
      q.moveTo(0, 0);
      q.lineTo(n, n);
    }
    q.stroke();
    return t.createPattern(tile, 'repeat');
  };

  const after = (t: CanvasRenderingContext2D, args: unknown[]) => {
    if (!fillCol || t.globalCompositeOperation !== 'source-over' || t.globalAlpha < 0.95 || (t.filter && t.filter !== 'none')) return;
    const path = args[0] instanceof Path2D ? args[0] : null;
    const lum = (0.299 * fillCol[0] + 0.587 * fillCol[1] + 0.114 * fillCol[2]) / 255;
    if (r.hatch && (shaded || lum < 0.6)) {
      hatchPat ??= pattern(t, false);
      crossPat ??= pattern(t, true);
      const pat = lum < 0.55 ? crossPat : hatchPat;
      if (pat) {
        t.save();
        t.shadowColor = 'transparent';
        t.globalAlpha = Math.min(0.55, 0.16 + Math.max(0, 0.95 - lum) * r.hatch);
        t.fillStyle = pat;
        if (path) t.fill(path);
        else t.fill();
        t.restore();
      }
    }
    if (r.ink) {
      t.save();
      t.shadowColor = 'transparent';
      t.strokeStyle = css(mixC(fillCol, INK, r.ink.dark));
      t.lineWidth = r.ink.w * unit;
      t.lineJoin = 'round';
      if (path) t.stroke(path);
      else t.stroke();
      t.restore();
    }
  };

  let cur = c;
  const proxy = new Proxy(c, {
    get(_t, k) {
      const t = cur;
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        if (r.grad === 'smooth') return (t[k] as (...a: number[]) => CanvasGradient).bind(t);
        return (...args: number[]) => {
          const rec: GradRec = { kind: k, args, stops: [] };
          const fake = { addColorStop: (o: number, col: string) => rec.stops.push([o, col]) };
          recs.set(fake, rec);
          return fake;
        };
      }
      if (k === 'fill') {
        return (...args: unknown[]) => {
          // a cut-out's paper shadow replaces the engine's soft ones, which would otherwise be cut out as pale halos
          if (r.cutout && t.filter && t.filter.includes('blur')) return;
          (t.fill as (...a: unknown[]) => void)(...args);
          after(t, args);
        };
      }
      if (k === 'stroke') {
        return (...args: unknown[]) => {
          if ((r.ink || r.pixel) && fillKeys.has(String(t.strokeStyle)) && t.lineWidth <= 1) return;
          (t.stroke as (...a: unknown[]) => void)(...args);
        };
      }
      const v = Reflect.get(t, k);
      return typeof v === 'function' ? v.bind(t) : v;
    },
    set(_t, k, v) {
      const t = cur;
      if (k === 'fillStyle' || k === 'strokeStyle') {
        let val = v;
        let keys: string[] = [];
        if (v && typeof v === 'object' && recs.has(v)) {
          const rec = recs.get(v)!;
          val = realize(t, rec) ?? 'rgba(0,0,0,0)';
          keys = rec.stops.map(([, q]) => normal(t, q));
        }
        Reflect.set(t, k, val);
        if (k === 'fillStyle') {
          const now = String(t.fillStyle);
          fillCol = typeof t.fillStyle === 'string' ? rgbaOf(now) : keys[0] !== undefined ? rgbaOf(keys[0]) : null;
          if (fillCol && fillCol[3] < 0.95) fillCol = null;
          fillKeys = new Set([now, ...keys]);
          shaded = keys.length > 0;
          if (r.pixel) {
            if (typeof t.fillStyle === 'string' && fillCol) used.add(now);
            for (const q of keys) if (rgbaOf(q)[3] > 0.95) used.add(q);
          }
        } else if (r.pixel && typeof t.strokeStyle === 'string') used.add(String(t.strokeStyle));
        return true;
      }
      if (k === 'filter' && !r.blur && typeof v === 'string' && v.includes('blur')) return Reflect.set(t, k, 'none');
      if (k === 'lineWidth' && r.pixel) return Reflect.set(t, k, Math.max(Number(v), 1 / scaleOf(t)));
      return Reflect.set(t, k, v);
    },
  });
  usedColours.set(proxy, used);
  targets.set(proxy, (next) => {
    const was = cur;
    cur = next;
    return was;
  });
  wrapped.add(proxy);
  return proxy;
}

/** Device pixels per user unit under the current transform (rotation included). */
const scaleOf = (t: CanvasRenderingContext2D) => {
  const m = typeof t.getTransform === 'function' ? t.getTransform() : null;
  return (m && Math.hypot(m.a, m.b)) || 1;
};

const normal = (t: CanvasRenderingContext2D, col: string) => {
  const was = t.fillStyle;
  t.fillStyle = col;
  const v = String(t.fillStyle);
  t.fillStyle = was;
  return v;
};

const targets = new WeakMap<object, (next: CanvasRenderingContext2D) => CanvasRenderingContext2D>();

/** Points a wrapped context at another canvas (a layer); returns the one it drew on before. */
export function retarget(c: CanvasRenderingContext2D, next: CanvasRenderingContext2D): CanvasRenderingContext2D | null {
  return targets.get(c)?.(next) ?? null;
}

/**
 * Paper cut-out: each queued thing (`fns`, one object each) is drawn on its own layer, then laid on the picture as a
 * paper piece: its silhouette grown by `border` in paper white, a soft shadow under that, then the piece itself.
 */
export function drawCutouts(c: CanvasRenderingContext2D, fns: readonly (() => void)[], s: number): void {
  if (typeof document === 'undefined') {
    fns.forEach((f) => f());
    return;
  }
  const main = retarget(c, c);
  if (!main) {
    fns.forEach((f) => f());
    return;
  }
  retarget(c, main);
  const W = main.canvas.width;
  const H = main.canvas.height;
  const mk = () => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    return cv.getContext('2d')!;
  };
  const layer = mk();
  const white = mk();
  const grown = mk();
  const scale = scaleOf(main);
  const b = Math.max(1.5, 0.032 * s * scale);
  const rings: [number, number][] = [];
  for (const r of [b, b * 0.55])
    for (let i = 0; i < 12; i++) rings.push([Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r]);
  for (const fn of fns) {
    layer.setTransform(1, 0, 0, 1, 0, 0);
    layer.clearRect(0, 0, W, H);
    layer.setTransform(main.getTransform());
    retarget(c, layer);
    try {
      fn();
    } finally {
      retarget(c, main);
    }
    white.globalCompositeOperation = 'source-over';
    white.clearRect(0, 0, W, H);
    white.drawImage(layer.canvas, 0, 0);
    white.globalCompositeOperation = 'source-in';
    white.fillStyle = '#FFFCF4';
    white.fillRect(0, 0, W, H);
    grown.clearRect(0, 0, W, H);
    grown.drawImage(white.canvas, 0, 0);
    for (const [dx, dy] of rings) grown.drawImage(white.canvas, dx, dy);
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.shadowColor = 'rgba(52,34,20,0.34)';
    main.shadowBlur = b * 1.4;
    main.shadowOffsetX = b * 0.55;
    main.shadowOffsetY = b * 0.9;
    main.drawImage(grown.canvas, 0, 0);
    main.shadowColor = 'transparent';
    main.drawImage(layer.canvas, 0, 0);
    main.restore();
  }
}

/** The opaque colours a wrapped context filled with, for snapping pixel art to them. */
export const usedColours = new WeakMap<object, Set<string>>();

/**
 * Pixel art's last step: every pixel becomes the nearest of the scene's own colours (and a darker, a deeper and a warm
 * light shade of each, for shadows and lamp light), and alpha goes hard. So anti-aliased edges become clean steps.
 */
export function snapToScene(cv: HTMLCanvasElement, colours: Iterable<string>): void {
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const base = [...new Set(colours)].map(rgbaOf).filter((q) => q[3] > 0.95);
  const pal: [number, number, number][] = [];
  const seen = new Set<string>();
  const put = (q: number[]) => {
    const k = q.map((v) => Math.round(v / 6)).join(',');
    if (seen.has(k)) return;
    seen.add(k);
    pal.push([clamp(q[0] ?? 0), clamp(q[1] ?? 0), clamp(q[2] ?? 0)]);
  };
  for (const q of base) {
    put(q);
    put([q[0] * 0.84, q[1] * 0.82, q[2] * 0.8]);
    put([q[0] * 0.68, q[1] * 0.64, q[2] * 0.62]);
    put([q[0] + (255 - q[0]) * 0.18, q[1] + (226 - q[1]) * 0.18, q[2] + (170 - q[2]) * 0.18]);
  }
  if (!pal.length) return;
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = img.data;
  const memo = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    if ((d[i + 3] ?? 0) < 128) {
      d[i + 3] = 0;
      continue;
    }
    const r = d[i] ?? 0;
    const g = d[i + 1] ?? 0;
    const b = d[i + 2] ?? 0;
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let j = memo.get(key);
    if (j === undefined) {
      let bd = Infinity;
      j = 0;
      pal.forEach((q, p) => {
        const dd = 3 * (r - q[0]) ** 2 + 4 * (g - q[1]) ** 2 + 2 * (b - q[2]) ** 2;
        if (dd < bd) {
          bd = dd;
          j = p;
        }
      });
      memo.set(key, j);
    }
    const q = pal[j] ?? pal[0]!;
    d[i] = q[0];
    d[i + 1] = q[1];
    d[i + 2] = q[2];
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
