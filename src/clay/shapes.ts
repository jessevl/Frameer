/**
 * @file shapes.ts
 * @description Shapes the clay kit's `Clay` lacks, for pictures built on it: a cone, circles standing in a wall plane (as points, as a path, or filled), an extruded convex outline, the outlines of a rounded and a turned rectangle, a gabled roof, and `sub` (a smaller clay at a point, for a thing drawn at its own scale). Materials come from the clay's own palette.
 * Used by: the apps' clay scenes.
 */
import { mix } from '../icons/palette';
import { Clay, material, type Material, type Point3 } from './clay';

/** A smaller clay at a point of a bigger one: `k` times its scale, the same canvas and palette. */
export function sub(K: Clay, x: number, y: number, z: number, k: number): Clay {
  return new Clay(K.c, ...K.p(x, y, z), K.s * k, K.pal);
}

const asMaterial = (color: string | Material, K: Clay): Material => (typeof color === 'string' ? material(color, K.pal) : color);

/** A cone standing on (x, y, z), pointing up. */
export function cone(K: Clay, x: number, y: number, z: number, r: number, h: number, color: string | Material): void {
  const m = asMaterial(color, K);
  const c = K.c;
  const [ax, ay] = K.p(x, y, z + h);
  const [cx, cy, rx, ry] = K.ell(x, y, z, r);
  const g = c.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, m.l);
  g.addColorStop(1, m.r);
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(cx - rx, cy);
  c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
  c.closePath();
  c.fillStyle = g;
  c.fill();
}

/** Lighthouse's circle step (32 points); Yard's pictures pass `Math.PI / 20` (40 points). */
const CIRCLE_STEP = Math.PI / 16;

/** The points of a circle standing in the plane y = y0 (it faces the lower left), as a path for `K.path`. */
export function circleYPoints(x0: number, y0: number, z0: number, r: number, step = CIRCLE_STEP): Point3[] {
  const pts: Point3[] = [];
  for (let a = 0; a < Math.PI * 2; a += step) pts.push([x0 + Math.cos(a) * r, y0, z0 + Math.sin(a) * r]);
  return pts;
}

/** The points of a circle standing in the plane x = x0 (it faces the lower right). */
export function circleXPoints(x0: number, y0: number, z0: number, r: number, step = CIRCLE_STEP): Point3[] {
  const pts: Point3[] = [];
  for (let a = 0; a < Math.PI * 2; a += step) pts.push([x0, y0 + Math.cos(a) * r, z0 + Math.sin(a) * r]);
  return pts;
}

/** A circle standing in the plane y = y0: the path only, the caller fills or strokes it. */
export function circleYPath(K: Clay, x0: number, y0: number, z0: number, r: number, step = CIRCLE_STEP): void {
  K.path(circleYPoints(x0, y0, z0, r, step));
}

/** A circle standing in the plane x = x0: the path only. */
export function circleXPath(K: Clay, x0: number, y0: number, z0: number, r: number, step = CIRCLE_STEP): void {
  K.path(circleXPoints(x0, y0, z0, r, step));
}

/** Fills a circle standing in the plane y = y0. */
export function circleY(K: Clay, x0: number, y0: number, z0: number, r: number, fill: string, step = CIRCLE_STEP): void {
  circleYPath(K, x0, y0, z0, r, step);
  K.c.fillStyle = fill;
  K.c.fill();
}

/** Fills a circle standing in the plane x = x0. */
export function circleX(K: Clay, x0: number, y0: number, z0: number, r: number, fill: string, step = CIRCLE_STEP): void {
  circleXPath(K, x0, y0, z0, r, step);
  K.c.fillStyle = fill;
  K.c.fill();
}

/** A convex outline raised from z by h. Only the sides that face the viewer are drawn, shaded by which way they face; the top takes `top` or the material's top. */
export function extrude(K: Clay, pts: readonly (readonly [number, number])[], z: number, h: number, color: string | Material, top?: string): void {
  const m = asMaterial(color, K);
  const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length;
  const cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length] ?? a;
    let nx = b[1] - a[1];
    let ny = a[0] - b[0];
    if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (nx + ny <= 0) return;
    const k = Math.max(0, Math.min(1, 0.5 + (nx - ny) / (2 * (Math.abs(nx) + Math.abs(ny)))));
    K.poly([[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h]], mix(m.l, m.r, k));
  });
  K.poly(pts.map((q): Point3 => [q[0], q[1], z + h]), top ?? m.t);
}

/** A rounded rectangle as a convex outline (for `extrude`), half sizes hw by hd, corners of radius r. */
export function rounded(cx: number, cy: number, hw: number, hd: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  const corners = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const;
  for (const [sx, sy, q] of corners) {
    for (let i = 0; i <= 4; i++) {
      const a = (q * Math.PI) / 2 + (i / 4) * (Math.PI / 2);
      pts.push([cx + sx * (hw - r) + Math.cos(a) * r, cy + sy * (hd - r) + Math.sin(a) * r]);
    }
  }
  return pts;
}

/** The corners of a rectangle of half-sizes w and d around (cx, cy), turned by a, on the floor (2D). */
export function rect(cx: number, cy: number, w: number, d: number, a = 0): [number, number][] {
  return ([[-w, -d], [w, -d], [w, d], [-w, d]] as const).map(([u, v]): [number, number] => [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)]);
}

/** The same rectangle at height z, as a polygon for `K.poly`. */
export function rectAt(cx: number, cy: number, z: number, w: number, d: number, a = 0): Point3[] {
  return rect(cx, cy, w, d, a).map(([x, y]): Point3 => [x, y, z]);
}

/** A gabled roof over a box at (x, y, z) of w by d, ridge along x, r high, in `color` over walls of `wall`. */
export function roof(K: Clay, x: number, y: number, z: number, w: number, d: number, r: number, color: string, wall: string): void {
  const m = material(color, K.pal);
  const e = 0.07;
  const ym = y + d / 2;
  K.poly([[x - e, y - e, z], [x + w + e, y - e, z], [x + w + e, ym, z + r], [x - e, ym, z + r]], mix(m.t, m.r, 0.35));
  K.poly([[x + w, y, z], [x + w, y + d, z], [x + w, ym, z + r]], material(wall, K.pal).r);
  K.poly([[x - e, y + d + e, z], [x + w + e, y + d + e, z], [x + w + e, ym, z + r], [x - e, ym, z + r]], m.l);
  K.line([x - e, ym, z + r], [x + w + e, ym, z + r], m.e, 1);
}
