/**
 * @file interior.ts
 * @description Pieces for drawing a real room from photographs, as close-ups: floors (planks, herringbone, large tiles, brick paving, decking, gravel),
 * walls (wallpapers, panel moulding, wooden slats, a marble slab, a lit niche, an attic slope with a roof window), window dressings (roman and
 * venetian blinds, sheers), lights (a scalloped pendant, pleated lanterns on a bar, a globe chandelier, track spots, sconces, reading spots, a
 * backlit round mirror, a mushroom lamp), and furniture (a modular sofa with a chaise, an oval rug, built-in cupboards, cane-door cabinets, a fluted
 * sideboard, a house-shaped bookcase, a child's metal bed, a papasan chair, a steel and glass partition, bar and office chairs, a floating vanity,
 * a shower screen and rain head, a towel ladder, a guitar on the wall, a lounge chair on a black frame, a cone floor lamp, a pegboard, egg
 * speakers, a ribbed glass lamp, an LED desk lamp, a spindle-back dining chair), and the garden (an olive tree in a planter, a shed with solar
 * panels, a sling chair, a bistro chair, a white metal bench, string and icicle lights, a fence, a shell sandpit, pumpkins, Portuguese tiles),
 * and light and shade (sunlight through a window, its beam and its patch on the floor, a lamp's pool of light, soft shade along the walls).
 * Walls follow the library: "Y" pieces are on the right wall (y = 0, along x), "X" pieces on the left wall (x = 0, along y). Floors and wall pieces
 * draw at once (call them first); standing things queue themselves back to front.
 * Used by: apps' own close-ups (Home Assistant's room pictures).
 */
import type { Point3 } from '../../clay';
import { mix } from '../../../icons/palette';
import { dk, lt, type Paint } from '../colors';
import { TAU, circ, hsh, rr, type Pt2, type Stage } from '../stage';
import { circX, circY, quadX, quadY } from './wall';

/** Which back wall: 'Y' is the right one (y = 0), 'X' the left one (x = 0). */
export type Side = 'X' | 'Y';
const onWall = (side: Side, at: number) => (a: number, z: number): Point3 => (side === 'Y' ? [a, at, z] : [at, a, z]);
const quad = (side: Side) => (side === 'Y' ? quadY : quadX);
const circW = (side: Side) => (side === 'Y' ? circY : circX);
const W = (st: Stage, k: number) => Math.max(0.6, st.s / k);

/* ---------- floors ---------- */

export type FloorKind = 'planks' | 'herringbone' | 'tiles' | 'bricks' | 'decking' | 'gravel';

/** A floor between (x0, y0) and (x1, y1): its colour and its pattern (joints in a darker tone). Draws at once. */
export function floor(st: Stage, x0: number, y0: number, x1: number, y1: number, kind: FloorKind, o: { col?: Paint; joint?: Paint; step?: number; z?: number } = {}): void {
  const C = st.col;
  const z = o.z ?? 0;
  const col = st.paint(o.col, kind === 'tiles' ? C.tile : kind === 'bricks' ? C.rust : kind === 'gravel' ? C.paver : C.wood);
  const j = st.paint(o.joint, dk(col, kind === 'tiles' ? 0.07 : 0.12));
  const p = st.fill([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], col);
  const c = st.c;
  c.save();
  c.clip(p);
  const zz = z + 0.001;
  const w = W(st, 140);
  if (kind === 'planks' || kind === 'decking') {
    const step = o.step ?? (kind === 'decking' ? 0.14 : 0.2);
    for (let y = y0, r = 0; y < y1; y += step, r++) {
      st.line([x0, y, zz], [x1, y, zz], j, w, kind === 'decking' ? 0.9 : 0.6);
      if (kind === 'planks') for (let x = x0 + hsh(r) * 1.2; x < x1; x += 1.2) st.line([x, y, zz], [x, y + step, zz], j, w, 0.45);
    }
  } else if (kind === 'tiles') {
    const step = o.step ?? 0.6;
    for (let y = y0; y <= y1; y += step) st.line([x0, y, zz], [x1, y, zz], j, w, 0.8);
    for (let x = x0; x <= x1; x += step) st.line([x, y0, zz], [x, y1, zz], j, w, 0.8);
  } else if (kind === 'herringbone' || kind === 'bricks') {
    // chevrons along y: columns of short boards, each column's boards leaning the other way
    const bw = o.step ?? (kind === 'bricks' ? 0.07 : 0.1);
    const L = bw * 4;
    for (let x = x0 - L, col2 = 0; x < x1 + L; x += L * 0.7071, col2++) {
      const dir = col2 % 2 ? 1 : -1;
      for (let y = y0 - L; y < y1 + L; y += bw) {
        const ax = x;
        const ay = y;
        st.line([ax, ay, zz], [ax + L * 0.7071, ay + dir * L * 0.7071, zz], j, w, 0.55);
      }
      st.line([x, y0, zz], [x, y1, zz], j, w, 0.7);
    }
    if (kind === 'bricks') for (let i = 0; i < 160; i++) st.disc(x0 + hsh(i) * (x1 - x0), y0 + hsh(i + 50) * (y1 - y0), zz, 0.012, lt(col, 0.18));
  } else if (kind === 'gravel') {
    for (let i = 0; i < Math.round((x1 - x0) * (y1 - y0) * 140); i++) st.disc(x0 + hsh(i * 1.7) * (x1 - x0), y0 + hsh(i * 2.3 + 9) * (y1 - y0), zz, 0.012 + hsh(i) * 0.012, hsh(i * 3.1) > 0.5 ? lt(col, 0.25) : dk(col, 0.12));
  }
  c.restore();
}

/* ---------- walls ---------- */

export type PaperKind = 'grasscloth' | 'arches' | 'ditsy';

/** Wallpaper on a back wall between a0 and a1 (along it) and z0 and z1: a woven grasscloth, quarter arches, or a tiny floral print. */
export function wallpaper(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, kind: PaperKind, o: { col?: Paint; ink?: Paint } = {}): void {
  const C = st.col;
  const col = st.paint(o.col, kind === 'arches' ? '#DCD5CB' : kind === 'ditsy' ? '#EDE6E2' : '#C9C0B6');
  const ink = st.paint(o.ink, kind === 'arches' ? lt(col, 0.45) : kind === 'ditsy' ? C.sageDeep : dk(col, 0.1));
  const at = 0.008;
  const pt = onWall(side, at + 0.001);
  st.fill(quad(side)(a0, a1, z0, z1, at), col);
  if (kind === 'grasscloth') {
    for (let z = z0 + 0.02, i = 0; z < z1; z += 0.028, i++) st.line(pt(a0, z), pt(a1, z), hsh(i) > 0.5 ? ink : lt(col, 0.12), W(st, 170), 0.5 + hsh(i * 3) * 0.4);
  } else if (kind === 'arches') {
    // a grid of quarter discs, turned by cell, in a paler tone with a soft shade under each
    const cell = 0.34;
    for (let a = a0, i = 0; a < a1 - 0.01; a += cell, i++)
      for (let z = z0, k = 0; z < z1 - 0.01; z += cell, k++) {
        const t = (i + k * 3) % 4;
        const cx = t === 0 || t === 3 ? a : Math.min(a + cell, a1);
        const cz = t < 2 ? z : Math.min(z + cell, z1);
        const pts: Point3[] = [pt(cx, cz)];
        for (let n = 0; n <= 10; n++) {
          const ang = (n / 10) * (Math.PI / 2) + t * (Math.PI / 2);
          const ea = cx + Math.cos(ang) * cell * 0.92;
          const ez = cz + Math.sin(ang) * cell * 0.92;
          if (ea >= a - 0.001 && ea <= a + cell + 0.001 && ez >= z - 0.001 && ez <= z + cell + 0.001) pts.push(pt(ea, ez));
        }
        if (pts.length > 3) st.fill(pts, (i + k) % 2 ? ink : lt(col, 0.2), false);
      }
  } else {
    for (let i = 0; i < Math.round((a1 - a0) * (z1 - z0) * 90); i++) {
      const a = a0 + hsh(i * 1.3) * (a1 - a0);
      const z = z0 + hsh(i * 2.9 + 4) * (z1 - z0);
      st.fill(circW(side)(a, z, 0.012, at + 0.002), hsh(i * 7.7) > 0.6 ? C.coralLight : hsh(i * 5.1) > 0.5 ? ink : C.blue, false);
    }
  }
}

/** Panel moulding: n tall framed panels on a back wall, as thin raised outlines in the wall's own colour. */
export function moulding(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, n: number, o: { wall?: Paint } = {}): void {
  const wall = st.paint(o.wall, st.col.wall);
  const gap = 0.14;
  const pw = (a1 - a0 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const a = a0 + i * (pw + gap);
    const sh = onWall(side, 0.013);
    const hi = onWall(side, 0.014);
    st.pline([sh(a, z0), sh(a + pw, z0), sh(a + pw, z1)], dk(wall, 0.12), W(st, 60));
    st.pline([hi(a + pw, z1), hi(a, z1), hi(a, z0)], lt(wall, 0.6), W(st, 60));
  }
}

/** Vertical wooden slats on a dark felt, as an acoustic panel or a headboard. */
export function slats(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { col?: Paint; back?: Paint; step?: number } = {}): void {
  const col = st.paint(o.col, st.col.walnut);
  st.fill(quad(side)(a0, a1, z0, z1, 0.012), st.paint(o.back, st.col.ink));
  const step = o.step ?? 0.06;
  for (let a = a0 + 0.008; a < a1 - 0.02; a += step) st.fill(quad(side)(a, a + step * 0.62, z0, z1, 0.03), mix(col, '#FFFFFF', hsh(a * 31) * 0.12));
}

/** A slab of veined marble on a back wall. */
export function marble(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { col?: Paint; vein?: Paint } = {}): void {
  const col = st.paint(o.col, '#8E8579');
  const vein = st.paint(o.vein, lt(col, 0.4));
  st.fill(quad(side)(a0, a1, z0, z1, 0.012), col);
  const pt = onWall(side, 0.014);
  for (let i = 0; i < 9; i++) {
    const pts: Point3[] = [];
    let a = a0 + hsh(i * 4.1) * (a1 - a0);
    let z = z0 + hsh(i * 2.2) * (z1 - z0) * 0.5;
    for (let k = 0; k < 7; k++) {
      pts.push(pt(Math.min(a1, Math.max(a0, a)), Math.min(z1, z)));
      a += (hsh(i * 9 + k) - 0.3) * 0.35;
      z += 0.18 + hsh(i + k * 5) * 0.12;
    }
    st.pline(pts, i % 3 ? vein : dk(col, 0.3), W(st, i % 3 ? 90 : 50), 0.7);
  }
}

/** A recessed shelf niche lit along its top, its back in another tone. */
export function niche(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { back?: Paint } = {}): void {
  const back = st.paint(o.back, dk(st.col.wall, 0.08));
  st.fill(quad(side)(a0, a1, z0, z1, 0.013), back);
  st.fill(quad(side)(a0, a1, z0, z0 + 0.03, 0.016), lt(back, 0.3));
  st.fill(quad(side)(a0, a1, z1 - 0.04, z1, 0.016), '#FFF2DC');
  const c = st.c;
  c.save();
  c.globalAlpha = 0.5;
  const g = st.K.grad(onWall(side, 0.015)(a0, z1), onWall(side, 0.015)(a0, z0), 'rgba(255,226,180,0.8)', 'rgba(255,226,180,0)');
  st.fill(quad(side)(a0, a1, z0, z1 - 0.04, 0.015), g, false);
  c.restore();
}

/**
 * An attic: the right wall is a knee wall to zKnee, and above it the roof slopes up towards the viewer, reaching zTop at y = run
 * (or the left wall with `side: 'X'`, the roof reaching zTop at x = run).
 * Roof windows sit on the slope between a0 and a1 along it, from t0 to t1 of the slope (`window`, or several in `windows`).
 */
export function attic(
  st: Stage,
  x0: number,
  x1: number,
  zKnee: number,
  run: number,
  zTop: number,
  o: { col?: Paint; side?: Side; window?: readonly [number, number, number, number]; windows?: readonly (readonly [number, number, number, number])[] } = {},
): void {
  const col = st.paint(o.col, st.col.white);
  const at = (a: number, t: number): Point3 => (o.side === 'X' ? [run * t, a, zKnee + (zTop - zKnee) * t] : [a, run * t, zKnee + (zTop - zKnee) * t]);
  st.fill([at(x0, 0), at(x1, 0), at(x1, 1), at(x0, 1)], st.K.grad(at(x0, 0), at(x0, 1), dk(col, 0.06), col));
  st.line(at(x0, 0), at(x1, 0), dk(col, 0.14), W(st, 50));
  for (const [a0, a1, t0, t1] of [...(o.window ? [o.window] : []), ...(o.windows ?? [])]) {
    st.fill([at(a0 - 0.05, t0 - 0.05), at(a1 + 0.05, t0 - 0.05), at(a1 + 0.05, t1 + 0.05), at(a0 - 0.05, t1 + 0.05)], lt(col, 0.4));
    st.fill([at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1)], st.K.grad(at(a0, t1), at(a0, t0), st.col.blue, st.col.sky));
    st.line(at(a0, t0), at(a1, t0), dk(col, 0.1), W(st, 40));
  }
}

/* ---------- window dressings ---------- */

/** A roman blind over a window on a back wall, drawn down by `drop` (0 to 1) of its height, folded. */
export function romanBlind(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, drop: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.linen);
  const zb = z1 - (z1 - z0) * drop;
  st.fill(quad(side)(a0 - 0.04, a1 + 0.04, zb, z1 + 0.06, 0.03), col);
  const pt = onWall(side, 0.032);
  for (let z = zb + 0.11; z < z1; z += 0.13) {
    st.line(pt(a0 - 0.04, z), pt(a1 + 0.04, z), dk(col, 0.12), W(st, 40));
    st.line(pt(a0 - 0.04, z + 0.02), pt(a1 + 0.04, z + 0.02), lt(col, 0.4), W(st, 70));
  }
  st.fill(quad(side)(a0 - 0.04, a1 + 0.04, zb, zb + 0.04, 0.035), dk(col, 0.08));
}

/** Venetian blinds of wooden slats over a window on a back wall, with their tapes. */
export function venetian(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.walnut);
  const pt = onWall(side, 0.03);
  for (let z = z0; z < z1; z += 0.05) st.fill(quad(side)(a0, a1, z, z + 0.03, 0.03), z % 0.1 < 0.05 ? col : lt(col, 0.1));
  for (const t of [0.2, 0.5, 0.8]) st.line(pt(a0 + (a1 - a0) * t, z0), pt(a0 + (a1 - a0) * t, z1), dk(col, 0.35), W(st, 90));
  st.fill(quad(side)(a0 - 0.03, a1 + 0.03, z1, z1 + 0.06, 0.035), dk(col, 0.2));
}

/** Sheer curtains hanging in soft folds on a back wall. */
export function sheers(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { col?: Paint; a?: number } = {}): void {
  const col = st.paint(o.col, st.col.cream);
  const c = st.c;
  c.save();
  c.globalAlpha = o.a ?? 0.8;
  st.fill(quad(side)(a0, a1, z0, z1, 0.04), col);
  c.restore();
  const pt = onWall(side, 0.042);
  for (let a = a0 + 0.05, i = 0; a < a1; a += 0.09, i++) st.line(pt(a, z0), pt(a, z1), i % 2 ? dk(col, 0.1) : lt(col, 0.5), W(st, 45), 0.8);
  st.line(pt(a0 - 0.05, z1 + 0.02), pt(a1 + 0.05, z1 + 0.02), st.col.graphite, W(st, 35));
}

/* ---------- lights ---------- */

const cord = (st: Stage, x: number, y: number, z0: number, z1: number) => st.line([x, y, z0], [x, y, z1], st.col.graphite, W(st, 60));

/** A wide pendant of scalloped linen petals. */
export function scallopPendant(st: Stage, x: number, y: number, z: number, r = 0.42, o: { col?: Paint; top?: number } = {}): void {
  const col = st.paint(o.col, st.col.linen);
  st.add(
    x,
    y,
    () => {
      cord(st, x, y, z + 0.18, o.top ?? z + 0.7);
      const pts: Pt2[] = Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * TAU;
        const k = 1 + 0.09 * Math.cos(a * 7);
        return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
      });
      st.prism(pts, z, 0.08, col, { soft: 0.45 });
      st.cone(x, y, z + 0.08, r * 0.55, 0.05, 0.12, lt(col, 0.2));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.2;
        st.line([x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2, z + 0.15], [x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05, z + 0.08], dk(col, 0.12), W(st, 80), 0.8);
      }
    },
    2.6,
  );
}

/** A pleated paper lantern, wider in its middle. */
export function pleatLantern(st: Stage, x: number, y: number, z: number, r = 0.13, h = 0.3, o: { col?: Paint; top?: number; bias?: number } = {}): void {
  const col = st.paint(o.col, st.col.cream);
  st.add(
    x,
    y,
    () => {
      cord(st, x, y, z + h, o.top ?? z + h + 0.5);
      st.cone(x, y, z, r * 0.72, r, h * 0.5, col);
      st.cone(x, y, z + h * 0.5, r, r * 0.72, h * 0.5, col);
      for (let i = 1; i < 8; i++) {
        const a = Math.PI * 0.25 + (i / 8) * Math.PI;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        st.pline([[x + ca * r * 0.72, y + sa * r * 0.72, z], [x + ca * r, y + sa * r, z + h * 0.5], [x + ca * r * 0.72, y + sa * r * 0.72, z + h]], dk(col, 0.1), W(st, 90), 0.8);
      }
    },
    o.bias ?? 2.6,
  );
}

/** A ceiling bar along x with pleated lanterns hanging at their own heights: [where along it (0 to 1), the lantern's bottom]. */
export function lanternBar(st: Stage, x0: number, x1: number, y: number, zTop: number, lamps: readonly (readonly [number, number])[], o: { col?: Paint } = {}): void {
  st.add(
    x1,
    y,
    () => {
      st.box(x0, y - 0.05, zTop, x1 - x0, 0.1, 0.04, st.col.cream);
    },
    2.4,
  );
  for (const [t, z] of lamps) pleatLantern(st, x0 + (x1 - x0) * t, y, z, 0.11, 0.26, { col: o.col, top: zTop });
}

/** A chandelier of smoked glass globes on black arms. */
export function globeChandelier(st: Stage, x: number, y: number, z: number, o: { glass?: Paint; top?: number } = {}): void {
  const glass = st.paint(o.glass, '#8F8A86');
  st.add(
    x,
    y,
    () => {
      cord(st, x, y, z, o.top ?? z + 0.5);
      const arms: [number, number, number][] = [[0.26, 0, 0.06], [-0.22, 0.05, -0.04], [0.02, 0.24, 0.1], [0.04, -0.22, -0.08]];
      for (const [dx, dy, dz] of arms) {
        st.line([x, y, z], [x + dx, y + dy, z + dz], st.col.ink, W(st, 45));
        st.sph(x + dx, y + dy, z + dz - 0.02, 0.1, glass);
      }
    },
    2.6,
  );
}

/** Black track lighting along a path at the ceiling, with spots at points along it (0 to 1). */
export function trackLights(st: Stage, pts: readonly Pt2[], z: number, spots: readonly number[]): void {
  const segs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const L = segs.reduce((a, b) => a + b, 0);
  const at = (t: number): Pt2 => {
    let d = t * L;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i] || i === segs.length - 1) {
        const k = segs[i] ? d / segs[i] : 0;
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
      }
      d -= segs[i];
    }
    return pts[0];
  };
  const [mx, my] = at(0.5);
  st.add(
    mx,
    my,
    () => {
      st.pline(pts.map((p) => [p[0], p[1], z] as Point3), st.col.ink, W(st, 14));
      for (const t of spots) {
        const [sx, sy] = at(t);
        st.line([sx, sy, z], [sx, sy, z - 0.08], st.col.ink, W(st, 40));
        st.cyl(sx, sy, z - 0.24, 0.05, 0.16, st.col.ink);
      }
    },
    2.8,
  );
}

/** A white plaster wall light washing up and down, on a back wall. */
export function sconce(st: Stage, side: Side, a: number, z: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.white);
  const pt = onWall(side, 0.02);
  const c = st.c;
  c.save();
  c.globalAlpha = 0.35;
  c.filter = `blur(${0.05 * st.s}px)`;
  st.fill(quad(side)(a - 0.1, a + 0.1, z - 0.32, z + 0.36, 0.014), '#FFF6E6');
  c.restore();
  if (side === 'Y') st.rbox(a - 0.12, 0.012, z - 0.05, 0.24, 0.07, 0.1, 0.03, col);
  else st.rbox(0.012, a - 0.12, z - 0.05, 0.07, 0.24, 0.1, 0.03, col);
  st.line(pt(a - 0.12, z + 0.05), pt(a + 0.12, z + 0.05), lt(col, 0.5), W(st, 60));
}

/** A black reading spot on a short arm, on a back wall. */
export function readingSpot(st: Stage, side: Side, a: number, z: number): void {
  const ink = st.col.ink;
  if (side === 'Y') {
    st.box(a - 0.03, 0.012, z - 0.06, 0.06, 0.02, 0.12, ink);
    st.box(a - 0.015, 0.03, z - 0.01, 0.03, 0.1, 0.02, ink);
    st.cyl(a, 0.16, z - 0.07, 0.055, 0.12, ink);
  } else {
    st.box(0.012, a - 0.03, z - 0.06, 0.02, 0.06, 0.12, ink);
    st.box(0.03, a - 0.015, z - 0.01, 0.1, 0.03, 0.02, ink);
    st.cyl(0.16, a, z - 0.07, 0.055, 0.12, ink);
  }
}

/** A large round mirror with a warm backlight glowing round its edge, on a back wall. */
export function backlitMirror(st: Stage, side: Side, ac: number, zc: number, r: number): void {
  const c = st.c;
  const C = circW(side);
  c.save();
  c.filter = `blur(${0.07 * st.s}px)`;
  st.fill(C(ac, zc, r + 0.07, 0.012), '#FFF4E2');
  c.restore();
  st.fill(C(ac, zc, r, 0.022), '#D7D8D4');
  const p = st.fill(C(ac, zc, r - 0.01, 0.023), st.K.grad(onWall(side, 0.023)(ac, zc + r), onWall(side, 0.023)(ac, zc - r), '#E6E8E6', '#BFC2BF'));
  c.save();
  c.clip(p);
  const pt = onWall(side, 0.024);
  st.line(pt(ac - r * 0.5, zc - r * 0.2), pt(ac + r * 0.1, zc + r * 0.8), '#FFFFFF', W(st, 16), 0.5);
  st.line(pt(ac - r * 0.1, zc - r * 0.5), pt(ac + r * 0.4, zc + r * 0.5), '#FFFFFF', W(st, 30), 0.4);
  c.restore();
}

/** A brass mushroom table lamp. */
export function mushroomLamp(st: Stage, x: number, y: number, z: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, '#C9A75E');
  st.cyl(x, y, z, 0.07, 0.02, col);
  st.cyl(x, y, z, 0.018, 0.2, col);
  st.cone(x, y, z + 0.18, 0.15, 0.03, 0.11, lt(col, 0.1));
}

/* ---------- furniture ---------- */

/** A sofa module: its width along the row, its colour, and its depth when deeper (a chaise has no back). */
export interface SofaModule {
  w: number;
  col?: Paint;
  /** A chaise: deeper, no back. */
  chaise?: number;
}

/**
 * A modular sofa: modules side by side along x (row 'x', backs against y) or along y (row 'y', backs against x),
 * each with its seat and back cushion; a chaise reaches deeper and has no back. `back: 'far'` puts the backs on the far side (the sofa
 * faces the back wall). Pillows at [module, colour].
 */
export function modularSofa(st: Stage, x: number, y: number, d: number, mods: readonly SofaModule[], o: { row?: 'x' | 'y'; back?: 'near' | 'far'; col?: Paint; pillows?: readonly (readonly [number, Paint])[] } = {}): void {
  const far = o.back === 'far';
  const base = st.paint(o.col, st.col.linen);
  let a = 0;
  mods.forEach((m, i) => {
    const col = st.paint(m.col, base);
    const dd = m.chaise ?? d;
    const [bx, by, bw, bd] = o.row === 'y' ? [x, y + a, dd, m.w] : [x + a, y, m.w, dd];
    const pill = o.pillows?.filter((p) => p[0] === i) ?? [];
    st.add(bx + bw / 2, by + bd / 2, () => {
      st.shadowR(bx, by, bw, bd, { h: 0.4, a: 0.18 });
      st.rbox(bx, by, 0.02, bw, bd, 0.3, 0.05, dk(col, 0.04));
      st.rbox(bx + 0.02, by + 0.02, 0.32, bw - 0.04, bd - 0.04, 0.1, 0.07, col, { soft: 0.35 });
      if (!m.chaise) {
        if (o.row === 'y') st.rbox(far ? bx + bw - 0.24 : bx, by + 0.02, 0.32, 0.24, bd - 0.04, 0.36, 0.08, lt(col, 0.06), { soft: 0.3 });
        else st.rbox(bx + 0.02, far ? by + bd - 0.24 : by, 0.32, bw - 0.04, 0.24, 0.36, 0.08, lt(col, 0.06), { soft: 0.3 });
      }
      pill.forEach(([, pc], k) => {
        const pcol = st.paint(pc, st.col.coralLight);
        if (o.row === 'y') st.rbox(far ? bx + bw - 0.34 : bx + 0.22, by + 0.12 + k * 0.36, 0.42, 0.12, 0.32, 0.3, 0.06, pcol, { soft: 0.4 });
        else st.rbox(bx + 0.12 + k * 0.36, far ? by + bd - 0.34 : by + 0.22, 0.42, 0.32, 0.12, 0.3, 0.06, pcol, { soft: 0.4 });
      });
    });
    a += m.w;
  });
}

/** An oval rug with a ribbed, tone-on-tone weave. */
export function ovalRug(st: Stage, x: number, y: number, w: number, d: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.cream);
  st.prism(rr(x, y, w, d, d / 2, 8), 0, 0.012, col, { flat: true });
  for (let k = 1; k < 5; k++) {
    const i = k * 0.09;
    st.pline([...rr(x + i, y + i, w - i * 2, d - i * 2, (d - i * 2) / 2, 8), rr(x + i, y + i, w - i * 2, d - i * 2, (d - i * 2) / 2, 8)[0]].map((p) => [p[0], p[1], 0.014] as Point3), dk(col, 0.07), W(st, 70), 0.8);
  }
}

/** Built-in cupboards along a back wall: flat (handleless) or shaker doors, knobs or bars, and open cubbies between `open` heights. */
export function builtIn(
  st: Stage,
  side: Side,
  a0: number,
  a1: number,
  d: number,
  h: number,
  o: { col?: Paint; doors?: number; style?: 'flat' | 'shaker'; handle?: 'knob' | 'bar' | 'none'; open?: readonly [number, number]; cubby?: Paint; books?: boolean; z?: number; bias?: number } = {},
): void {
  const C = st.col;
  const col = st.paint(o.col, C.cream);
  const z = o.z ?? 0;
  const cx = side === 'Y' ? (a0 + a1) / 2 : d / 2;
  const cy = side === 'Y' ? d / 2 : (a0 + a1) / 2;
  st.add(
    cx,
    cy,
    () => {
      if (side === 'Y') st.box(a0, 0, z, a1 - a0, d, h, col);
      else st.box(0, a0, z, d, a1 - a0, h, col);
      const f = onWall(side, d + 0.002);
      const n = o.doors ?? Math.max(1, Math.round((a1 - a0) / 0.5));
      const dw = (a1 - a0) / n;
      const seam = dk(col, 0.16);
      for (let i = 1; i < n; i++) st.line(f(a0 + i * dw, z), f(a0 + i * dw, z + h), seam, W(st, 70));
      if (o.open) {
        const [o0, o1] = o.open;
        const q: Point3[] = side === 'Y' ? quadY(a0 + 0.03, a1 - 0.03, z + o0, z + o1, d + 0.003) : quadX(a0 + 0.03, a1 - 0.03, z + o0, z + o1, d + 0.003);
        st.fill(q, st.paint(o.cubby, C.ink));
        for (let i = 1; i < n; i++) st.fill(side === 'Y' ? quadY(a0 + i * dw - 0.015, a0 + i * dw + 0.015, z + o0, z + o1, d + 0.004) : quadX(a0 + i * dw - 0.015, a0 + i * dw + 0.015, z + o0, z + o1, d + 0.004), dk(col, 0.06));
        if (o.books)
          for (let i = 0; i < n; i++)
            for (let k = 0; k < 6; k++) {
              if (hsh(i * 7 + k) < 0.35) continue;
              const ba = a0 + i * dw + 0.06 + k * (dw - 0.12) / 6;
              const bh = (o1 - o0) * (0.55 + hsh(k + i) * 0.3);
              st.fill(side === 'Y' ? quadY(ba, ba + 0.04, z + o0, z + o0 + bh, d + 0.005) : quadX(ba, ba + 0.04, z + o0, z + o0 + bh, d + 0.005), [C.coral, C.blue, C.mustard, C.sage, C.cream, C.rust][(i + k) % 6]);
            }
        st.line(f(a0, z + o0), f(a1, z + o0), lt(col, 0.3), W(st, 40));
      }
      for (let i = 0; i < n; i++) {
        const l = a0 + i * dw;
        const parts: [number, number][] = o.open ? [[0, o.open[0]], [o.open[1], h]] : [[0, h]];
        for (const [p0, p1] of parts) {
          if (p1 - p0 < 0.05) continue;
          st.line(f(a0, z + p0), f(a1, z + p0), seam, W(st, 90), 0.7);
          if (o.style === 'shaker') {
            const m = 0.06;
            const zz = (p1 - p0) > 1.2 ? [[p0 + m, p0 + (p1 - p0) * 0.48], [p0 + (p1 - p0) * 0.52, p1 - m]] : [[p0 + m, p1 - m]];
            for (const [q0, q1] of zz) st.pline([f(l + m, z + q0), f(l + dw - m, z + q0), f(l + dw - m, z + q1), f(l + m, z + q1), f(l + m, z + q0)], seam, W(st, 80), 0.85);
          }
          const hz = z + Math.min(p1 - 0.12, p0 + 1.0);
          const ha = i % 2 ? l + 0.07 : l + dw - 0.07;
          if (o.handle === 'knob') st.fill(circW(side)(ha, hz, 0.022, d + 0.006), C.oak);
          else if (o.handle === 'bar') st.line(f(ha, hz - 0.08), f(ha, hz + 0.08), C.graphite, W(st, 30));
        }
      }
    },
    o.bias ?? 0,
  );
}

/** Pine cabinets with cane-webbing doors, against the right wall (facing +y), or the left wall with `face: 'x'` (facing +x). */
export function caneCabinets(st: Stage, x: number, y: number, w: number, d: number, h: number, o: { doors?: number; col?: Paint; face?: 'y' | 'x' } = {}): void {
  const col = st.paint(o.col, '#E3C79A');
  const cane = '#D9BE8C';
  if (o.face === 'x') {
    // against the left wall: w is the depth (along x), d the length along the wall, the fronts at x + w
    st.add(x + w / 2, y + d / 2, () => {
      st.shadowR(x, y, w, d, { h: 0.6, a: 0.16 });
      st.box(x, y, 0, w, d, h, col);
      const n = o.doors ?? Math.round(d / 0.4);
      const dw = d / n;
      const fx = x + w + 0.003;
      for (let i = 0; i < n; i++) {
        const l = y + i * dw;
        for (const [z0, z1] of [[0.18, h * 0.52], [h * 0.56, h - 0.08]]) {
          st.fill(quadX(l + 0.06, l + dw - 0.06, z0, z1, fx), cane);
          for (let a = l + 0.08; a < l + dw - 0.06; a += 0.035) st.line([fx + 0.001, a, z0], [fx + 0.001, a, z1], dk(cane, 0.15), W(st, 140), 0.7);
          for (let zz = z0 + 0.02; zz < z1; zz += 0.035) st.line([fx + 0.001, l + 0.06, zz], [fx + 0.001, l + dw - 0.06, zz], dk(cane, 0.15), W(st, 140), 0.7);
        }
        st.line([fx, l, 0], [fx, l, h], dk(col, 0.2), W(st, 60));
      }
      st.fill(quadX(y, y + d, 0.04, 0.16, fx), dk(col, 0.06));
    });
    return;
  }
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 0.6, a: 0.16 });
    st.box(x, y, 0, w, d, h, col);
    const n = o.doors ?? Math.round(w / 0.4);
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      const l = x + i * dw;
      for (const [z0, z1] of [[0.18, h * 0.52], [h * 0.56, h - 0.08]]) {
        st.fill(quadY(l + 0.06, l + dw - 0.06, z0, z1, y + d + 0.003), cane);
        for (let a = l + 0.08; a < l + dw - 0.06; a += 0.035) st.line([a, y + d + 0.004, z0], [a, y + d + 0.004, z1], dk(cane, 0.15), W(st, 140), 0.7);
        for (let zz = z0 + 0.02; zz < z1; zz += 0.035) st.line([l + 0.06, y + d + 0.004, zz], [l + dw - 0.06, y + d + 0.004, zz], dk(cane, 0.15), W(st, 140), 0.7);
      }
      st.line([l, y + d + 0.003, 0], [l, y + d + 0.003, h], dk(col, 0.2), W(st, 60));
    }
    st.fill(quadY(x, x + w, 0.04, 0.16, y + d + 0.003), dk(col, 0.06));
  });
}

/** A low sideboard with rounded ends and fluted fronts. */
export function flutedSideboard(st: Stage, x: number, y: number, w: number, d: number, h: number, o: { col?: Paint; on?: (z: number) => void } = {}): void {
  const col = st.paint(o.col, st.col.oak);
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 0.4, a: 0.18 });
    st.rbox(x, y, 0.06, w, d, h - 0.06, d / 2.2, col, { n: 6 });
    for (let a = x + 0.12; a < x + w - 0.12; a += 0.035) st.line([a, y + d + 0.002, 0.08], [a, y + d + 0.002, h - 0.03], dk(col, 0.12), W(st, 110), 0.8);
    o.on?.(h);
  });
}

/** A house-shaped bookcase (a pitched roof over cubbies and two doors) against the right wall, facing +y. */
export function houseBookcase(st: Stage, x: number, y: number, w: number, h: number, o: { col?: Paint } = {}): void {
  const C = st.col;
  const col = st.paint(o.col, C.white);
  const d = 0.3;
  const roof = w * 0.42;
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 0.8, a: 0.16 });
    const yf = y + d;
    st.fill([[x + w, y, 0.08], [x + w, yf, 0.08], [x + w, yf, h], [x + w, y, h]], dk(col, 0.1));
    st.fill([[x + w / 2, y, h + roof], [x + w, y, h], [x + w, yf, h], [x + w / 2, yf, h + roof]], dk(col, 0.04));
    st.fill([[x, yf, 0.08], [x + w, yf, 0.08], [x + w, yf, h], [x + w / 2, yf, h + roof], [x, yf, h]], col);
    // the attic, the cubbies, the books and the doors
    st.fill([[x + 0.06, yf + 0.001, h + 0.02], [x + w - 0.06, yf + 0.001, h + 0.02], [x + w / 2, yf + 0.001, h + roof - 0.08]], dk(col, 0.12));
    const rows = [[h * 0.62, h - 0.04], [h * 0.36, h * 0.6]];
    for (const [z0, z1] of rows)
      for (let i = 0; i < 3; i++) {
        const l = x + 0.05 + (i * (w - 0.1)) / 3;
        st.fill(quadY(l + 0.02, l + (w - 0.1) / 3 - 0.02, z0, z1, yf + 0.001), dk(col, 0.12));
        for (let k = 0; k < 4; k++) if (hsh(i * 3 + k + z0) > 0.35) st.fill(quadY(l + 0.04 + k * 0.045, l + 0.075 + k * 0.045, z0, z0 + (z1 - z0) * (0.6 + hsh(k) * 0.3), yf + 0.002), [C.coral, C.mustard, C.blue, C.sage, C.coralLight][(i + k) % 5]);
      }
    st.line([x + w / 2, yf + 0.002, 0.1], [x + w / 2, yf + 0.002, h * 0.33], dk(col, 0.2), W(st, 60));
    for (const a of [x + w / 2 - 0.06, x + w / 2 + 0.06]) st.fill(circY(a, h * 0.24, 0.022, yf + 0.003), dk(col, 0.35));
    for (const lx of [x + 0.06, x + w - 0.06]) st.line([lx, yf - 0.04, 0], [lx, yf - 0.04, 0.08], C.oak, W(st, 25));
  });
}

/** A child's bed with a white tubular metal frame and an arched headboard, the head against the left wall. */
export function metalBed(st: Stage, x: number, y: number, w: number, d: number, o: { sheet?: Paint; duvet?: Paint; col?: Paint } = {}): void {
  const C = st.col;
  const frame = st.paint(o.col, C.white);
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 0.4, a: 0.16 });
    const lw = W(st, 30);
    const head = (xx: number, top: number) => {
      const pts: Point3[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push([xx, y + t * d, 0.36 + (top - 0.36) * Math.sin(t * Math.PI) ** 0.6]);
      }
      st.pline(pts, frame, lw);
      for (let i = 1; i < 8; i++) {
        const t = i / 8;
        st.line([xx, y + t * d, 0], [xx, y + t * d, 0.36 + (top - 0.36) * Math.sin(t * Math.PI) ** 0.6], frame, lw * 0.7);
      }
      st.line([xx, y, 0], [xx, y, 0.42], frame, lw);
      st.line([xx, y + d, 0], [xx, y + d, 0.42], frame, lw);
    };
    head(x + 0.03, 0.82);
    st.rbox(x + 0.06, y + 0.04, 0.18, w - 0.1, d - 0.08, 0.12, 0.05, st.paint(o.sheet, C.blush));
    st.rbox(x + 0.1, y + 0.1, 0.3, 0.32, d - 0.2, 0.07, 0.07, C.white, { soft: 0.4 });
    st.rbox(x + 0.42, y + 0.05, 0.3, w - 0.5, d - 0.1, 0.07, 0.07, st.paint(o.duvet, C.cream), { soft: 0.3 });
    st.pline([[x, y + d, 0.36], [x + w, y + d, 0.36]], frame, lw);
    head(x + w - 0.03, 0.5);
  });
}

/** A round rattan papasan chair with its cushion. */
export function papasan(st: Stage, x: number, y: number, r = 0.48, o: { cushion?: Paint } = {}): void {
  const rattan = '#B98E5A';
  st.add(x, y, () => {
    st.shadowC(x, y, r * 0.8, { h: 0.4, a: 0.18 });
    st.cone(x, y, 0, r * 0.6, r * 0.45, 0.24, rattan);
    st.prism(circ(x, y, r, 28), 0.26, 0.12, rattan);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      st.line([x + Math.cos(a) * r, y + Math.sin(a) * r, 0.38], [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.26], dk(rattan, 0.2), W(st, 120));
    }
    st.prism(circ(x, y, r * 0.86, 24), 0.38, 0.1, st.paint(o.cushion, st.col.cream), { soft: 0.5 });
  });
}

/** A black steel frame with glass panes, standing along y at x (a partition), h high. */
export function glassWall(st: Stage, x: number, y0: number, y1: number, h: number, o: { rails?: readonly number[] } = {}): void {
  st.add(
    x,
    (y0 + y1) / 2,
    () => {
      const c = st.c;
      c.save();
      c.globalAlpha = 0.22;
      st.fill([[x, y0, 0], [x, y1, 0], [x, y1, h], [x, y0, h]], st.col.glass);
      c.restore();
      const ink = st.col.ink;
      const lw = W(st, 20);
      for (const yy of [y0, y1]) st.line([x, yy, 0], [x, yy, h], ink, lw);
      for (const z of [0.02, h, ...(o.rails ?? [0.95, 1.7])]) st.line([x, y0, z], [x, y1, z], ink, lw);
      st.line([x, (y0 + y1) / 2, 0], [x, (y0 + y1) / 2, h], ink, lw * 0.8);
    },
    0.1,
  );
}

/** A bar stool: a square wooden seat on white hairpin legs. */
export function barStool(st: Stage, x: number, y: number, h = 0.7, o: { seat?: Paint; legs?: Paint } = {}): void {
  st.add(x, y, () => {
    st.shadowR(x - 0.17, y - 0.17, 0.34, 0.34, { h: 0.5, a: 0.14 });
    const legs = st.paint(o.legs, st.col.white);
    for (const [dx, dy] of [[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]]) st.line([x + dx, y + dy, 0], [x + dx * 0.7, y + dy * 0.7, h], legs, W(st, 28));
    st.line([x - 0.13, y - 0.13, h * 0.35], [x + 0.13, y + 0.13, h * 0.35], legs, W(st, 40));
    st.rbox(x - 0.16, y - 0.16, h, 0.32, 0.32, 0.05, 0.04, st.paint(o.seat, st.col.walnut));
  });
}

/** An office chair: five-star base, a seat and a tall mesh back, its back towards the viewer by default. */
export function officeChair(st: Stage, x: number, y: number, o: { col?: Paint; back?: 'S' | 'E' | 'N' | 'W' } = {}): void {
  const col = st.paint(o.col, st.col.graphite);
  st.add(x, y, () => {
    st.shadowC(x, y, 0.3, { h: 0.4, a: 0.16 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      st.line([x, y, 0.06], [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0.04], st.col.steel, W(st, 30));
      st.sph(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0.03, 0.03, st.col.ink);
    }
    st.cyl(x, y, 0.06, 0.03, 0.36, st.col.steel);
    st.rbox(x - 0.24, y - 0.22, 0.42, 0.48, 0.46, 0.07, 0.08, col, { soft: 0.2 });
    const b = o.back ?? 'S';
    if (b === 'S') st.rbox(x - 0.22, y + 0.2, 0.5, 0.44, 0.06, 0.6, 0.08, dk(col, 0.1));
    else if (b === 'E') st.rbox(x + 0.2, y - 0.22, 0.5, 0.06, 0.44, 0.6, 0.08, dk(col, 0.1));
    else if (b === 'N') st.rbox(x - 0.22, y - 0.26, 0.5, 0.44, 0.06, 0.6, 0.08, dk(col, 0.1));
    else st.rbox(x - 0.26, y - 0.22, 0.5, 0.06, 0.44, 0.6, 0.08, dk(col, 0.1));
  });
}

/** A floating vanity on the right wall: a thick white basin top over a dark wooden drawer, an open shelf at its end, a tap from the wall. */
export function floatingVanity(st: Stage, x: number, w: number, o: { z?: number; d?: number; body?: Paint; top?: Paint } = {}): void {
  const z = o.z ?? 0.62;
  const d = o.d ?? 0.5;
  const body = st.paint(o.body, '#5C4434');
  const top = st.paint(o.top, st.col.white);
  st.add(x + w / 2, d / 2, () => {
    st.shadowR(x, 0, w, d, { h: 0.8, a: 0.14 });
    st.box(x + 0.04, 0, z - 0.42, w - 0.08, d - 0.04, 0.42, body);
    st.fill(quadY(x + w - 0.36, x + w - 0.08, z - 0.38, z - 0.04, d - 0.035), dk(body, 0.35));
    st.line([x + 0.1, d - 0.035, z - 0.2], [x + w - 0.42, d - 0.035, z - 0.2], dk(body, 0.25), W(st, 70));
    st.rbox(x, 0, z, w, d, 0.16, 0.03, top, { soft: 0.3 });
    st.prism(rr(x + w * 0.2, 0.12, w * 0.6, d * 0.6, 0.05), z + 0.1, 0.06, dk(top, 0.08), { flat: true });
    st.line([x + w * 0.5, 0.01, z + 0.36], [x + w * 0.5, 0.18, z + 0.36], st.col.steel, W(st, 22));
  });
}

/** A frameless glass shower screen standing along y at x. */
export function showerScreen(st: Stage, x: number, y0: number, y1: number, h: number): void {
  st.add(
    x,
    (y0 + y1) / 2,
    () => {
      const c = st.c;
      c.save();
      c.globalAlpha = 0.2;
      st.fill([[x, y0, 0], [x, y1, 0], [x, y1, h], [x, y0, h]], st.col.glass);
      c.restore();
      st.pline([[x, y0, 0], [x, y1, 0], [x, y1, h], [x, y0, h], [x, y0, 0]], '#FFFFFF', W(st, 50), 0.8);
      st.line([x, y0, h], [0.01, y0, h], st.col.steel, W(st, 40));
    },
    0.2,
  );
}

/** A ceiling-mounted rain shower head. */
export function rainHead(st: Stage, x: number, y: number, z: number, o: { top?: number } = {}): void {
  st.add(
    x,
    y,
    () => {
      st.line([x, y, z], [x, y, o.top ?? z + 0.3], st.col.steel, W(st, 30));
      st.prism(circ(x, y, 0.16, 20), z - 0.02, 0.02, st.col.steel);
    },
    2.5,
  );
}

/** A bamboo towel ladder leaning on the right wall, a towel over a rung. */
export function towelLadder(st: Stage, x: number, h = 1.8, o: { towel?: Paint } = {}): void {
  const bamboo = '#C9A26B';
  st.add(x + 0.2, 0.2, () => {
    for (const dx of [0, 0.36]) st.line([x + dx, 0.34, 0], [x + dx, 0.03, h], bamboo, W(st, 22));
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      st.line([x, 0.34 - t * 0.31, t * h], [x + 0.36, 0.34 - t * 0.31, t * h], bamboo, W(st, 34));
    }
    const t = 3 / 6;
    st.fill([[x + 0.02, 0.36 - t * 0.31, t * h], [x + 0.34, 0.36 - t * 0.31, t * h], [x + 0.34, 0.38 - t * 0.31, t * h - 0.42], [x + 0.02, 0.38 - t * 0.31, t * h - 0.42]], st.paint(o.towel, st.col.linen));
  });
}

/** An acoustic guitar hanging on a back wall. */
export function guitar(st: Stage, side: Side, a: number, z: number): void {
  const C = circW(side);
  const Q = quad(side);
  const wood = '#D9A85E';
  st.wallShadow(C(a + 0.03, z - 0.02, 0.2, 0.012), 0.12);
  st.fill(Q(a - 0.025, a + 0.025, z + 0.2, z + 0.85, 0.03), '#6E4A2F');
  st.fill(Q(a - 0.04, a + 0.04, z + 0.85, z + 1.0, 0.03), '#3F2C20');
  st.fill(C(a, z, 0.21, 0.025), dk(wood, 0.3));
  st.fill(C(a, z, 0.2, 0.026), wood);
  st.fill(C(a, z + 0.22, 0.15, 0.025), dk(wood, 0.3));
  st.fill(C(a, z + 0.22, 0.14, 0.026), wood);
  st.fill(C(a, z + 0.1, 0.055, 0.027), '#2E241D');
  st.fill(Q(a - 0.06, a + 0.06, z - 0.1, z - 0.075, 0.028), '#3F2C20');
}

/** A closed door in a back wall between a0 and a1 (along it), h high: a white leaf in its frame, a black lever. */
export function wallDoor(st: Stage, side: Side, a0: number, a1: number, h = 2.3, o: { col?: Paint; frame?: Paint; handle?: 'left' | 'right' } = {}): void {
  const col = st.paint(o.col, st.col.white);
  const Q = quad(side);
  st.fill(Q(a0 - 0.05, a1 + 0.05, 0, h + 0.05, 0.01), st.paint(o.frame, st.col.white));
  st.fill(Q(a0, a1, 0, h, 0.02), dk(col, 0.03));
  const pt = onWall(side, 0.022);
  st.pline([pt(a0, 0), pt(a0, h), pt(a1, h), pt(a1, 0)], dk(col, 0.14), W(st, 70));
  const ha = o.handle === 'left' ? a0 + 0.08 : a1 - 0.08;
  const hb = o.handle === 'left' ? ha + 0.13 : ha - 0.13;
  st.line(pt(ha, 1.02), pt(hb, 1.02), st.col.ink, W(st, 22));
}

/* ---------- garden ---------- */

/** An olive tree in a white rendered planter box. */
export function olivePlanter(st: Stage, x: number, y: number, w = 1.1, o: { planter?: Paint } = {}): void {
  const C = st.col;
  const leaf = '#A8B39A';
  st.add(x + w / 2, y + w / 2, () => {
    st.shadowR(x, y, w, w, { h: 1.4, a: 0.2 });
    st.box(x, y, 0, w, w, 0.5, st.paint(o.planter, C.white));
    st.fill([[x + 0.05, y + 0.05, 0.501], [x + w - 0.05, y + 0.05, 0.501], [x + w - 0.05, y + w - 0.05, 0.501], [x + 0.05, y + w - 0.05, 0.501]], '#5E4A3A');
    const cx = x + w / 2;
    const cy = y + w / 2;
    st.pline([[cx, cy, 0.5], [cx - 0.06, cy + 0.02, 0.8], [cx + 0.04, cy - 0.02, 1.05], [cx - 0.02, cy, 1.25]], '#6B5A48', W(st, 7));
    st.pline([[cx, cy, 0.9], [cx + 0.25, cy - 0.1, 1.25]], '#6B5A48', W(st, 14));
    const blobs: [number, number, number, number][] = [[0, 0, 1.55, 0.42], [-0.32, 0.2, 1.4, 0.32], [0.3, -0.18, 1.45, 0.34], [0.1, 0.3, 1.32, 0.3], [-0.2, -0.28, 1.5, 0.28], [0.05, -0.02, 1.85, 0.3]];
    for (const [dx, dy, dz, r] of blobs) st.sph(cx + dx, cy + dy, dz, r, mix(leaf, '#FFFFFF', hsh(dx * 9 + dz) * 0.15));
    for (let i = 0; i < 40; i++) st.disc(cx + (hsh(i) - 0.5) * 0.9, cy + (hsh(i + 7) - 0.5) * 0.9, 1.5 + hsh(i + 3) * 0.5, 0.02, lt(leaf, 0.4));
  });
}

/**
 * A garden shed of dark stained boards with a flat roof, solar panels on it (2 x 1 m units in centred rows, tilted to face -y)
 * and a pale door `door` along its front (+y), or along its right side (+x) with `doorSide: 'E'`.
 */
export function gardenShed(st: Stage, x: number, y: number, w: number, d: number, h: number, o: { col?: Paint; solar?: boolean; door?: number; doorSide?: 'S' | 'E' } = {}): void {
  const col = st.paint(o.col, '#4D4C4E');
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 1.4, a: 0.22 });
    st.box(x, y, 0, w, d, h, col);
    for (let z = 0.12; z < h; z += 0.12) {
      st.line([x, y + d + 0.002, z], [x + w, y + d + 0.002, z], dk(col, 0.25), W(st, 90));
      st.line([x + w + 0.002, y, z], [x + w + 0.002, y + d, z], dk(col, 0.3), W(st, 90));
    }
    if (o.door !== undefined) {
      const dw = 0.85;
      const dh = h - 0.22;
      if (o.doorSide === 'E') {
        const fx = x + w + 0.004;
        const a0 = y + o.door;
        st.fill(quadX(a0 - 0.04, a0 + dw + 0.04, 0, dh + 0.04, fx), '#D9D6D0');
        st.fill(quadX(a0, a0 + dw, 0.02, dh, fx + 0.001), '#F2F0EC');
        for (let a = a0 + 0.12; a < a0 + dw - 0.05; a += 0.12) st.line([fx + 0.002, a, 0.05], [fx + 0.002, a, dh - 0.03], '#DEDAD3', W(st, 110));
        st.line([fx + 0.003, a0 + 0.1, 1.02], [fx + 0.003, a0 + 0.22, 1.02], st.col.ink, W(st, 22));
      } else st.fill(quadY(x + o.door, x + o.door + dw, 0.02, h - 0.2, y + d + 0.004), '#E9E4DA');
    }
    st.box(x - 0.08, y - 0.08, h, w + 0.16, d + 0.16, 0.1, '#D9D6D0');
    if (o.solar !== false) {
      // 2 x 1 m units (2 m along x), as many rows as fit, centred; tilted up at the front (+y) so they face the back (-y), on frames
      const pw = 2.0;
      const pl = 1.0;
      const gap = 0.3;
      const n = Math.max(1, Math.floor((w - 0.3 + 0.08) / (pw + 0.08)));
      const rows = Math.max(1, Math.floor((d - 0.3 + gap) / (pl + gap)));
      const x0 = x + (w - (n * pw + (n - 1) * 0.08)) / 2;
      const y0 = y + (d - (rows * pl + (rows - 1) * gap)) / 2;
      const zt = h + 0.1;
      const lo = zt + 0.06;
      const hi = zt + 0.36;
      for (let r = 0; r < rows; r++)
        for (let i = 0; i < n; i++) {
          const px = x0 + i * (pw + 0.08);
          const py = y0 + r * (pl + gap);
          const zAt = (t: number) => lo + (hi - lo) * t;
          st.box(px + 0.08, py + pl - 0.1, zt, pw - 0.16, 0.14, 0.06, '#C9C5BE');
          st.box(px + 0.08, py - 0.02, zt, pw - 0.16, 0.12, 0.05, '#C9C5BE');
          const q: Point3[] = [[px, py, lo], [px + pw, py, lo], [px + pw, py + pl, hi], [px, py + pl, hi]];
          st.fill(q, st.K.grad(q[0], q[3], '#3E4A60', '#27303E'));
          for (let k = 1; k < 12; k++) st.line([px + (k * pw) / 12, py, lo + 0.001], [px + (k * pw) / 12, py + pl, hi + 0.001], k === 6 ? '#8A93A3' : '#4F5A6D', W(st, k === 6 ? 70 : 150), 0.9);
          for (let k = 1; k < 6; k++) st.line([px, py + (k * pl) / 6, zAt(k / 6) + 0.001], [px + pw, py + (k * pl) / 6, zAt(k / 6) + 0.001], '#4F5A6D', W(st, 150), 0.9);
          st.fill([[px + pw, py, lo], [px + pw, py + pl, hi], [px + pw, py + pl, zt], [px + pw, py, zt]], '#7C8188');
          st.fill([[px, py + pl, zt], [px + pw, py + pl, zt], [px + pw, py + pl, hi], [px, py + pl, hi]], '#9AA0A8');
          st.pline([...q, q[0]], '#C9CDD3', W(st, 60));
        }
    }
  });
}

/* ---------- light and shade ---------- */

/**
 * Sunlight through a window on a back wall falling on the floor: the window's shape thrown into the room and down,
 * soft-edged and warm. Draw it after the floor and before what stands on it.
 */
export function sunPatch(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { a?: number; reach?: number; slant?: number; beam?: boolean } = {}): void {
  const kx = o.reach ?? 0.8;
  const ky = o.slant ?? 0.35;
  const on = (a: number, z: number): Point3 => (side === 'X' ? [z * kx, a + z * ky, 0.003] : [a + z * ky, z * kx, 0.003]);
  const win = (a: number, z: number): Point3 => (side === 'X' ? [0.02, a, z] : [a, 0.02, z]);
  const c = st.c;
  c.save();
  c.globalAlpha = o.a ?? 0.34;
  c.filter = `blur(${0.035 * st.s}px)`;
  const q = [on(a0, z0), on(a1, z0), on(a1, z1), on(a0, z1)];
  st.fill(q, st.K.grad(q[0], q[3], '#FFF7E4', '#FFEFD0'), false);
  c.restore();
  if (o.beam === false) return;
  // the beam through the air: its top face and its far side, faint, fading towards the floor
  c.save();
  c.filter = `blur(${0.06 * st.s}px)`;
  const g = (p: Point3, r: Point3) => st.K.grad(p, r, 'rgba(255,244,222,0.22)', 'rgba(255,244,222,0.03)');
  st.fill([win(a0, z1), win(a1, z1), on(a1, z1), on(a0, z1)], g(win(a0, z1), on(a0, z1)), false);
  st.fill([win(a1, z0), win(a1, z1), on(a1, z1), on(a1, z0)], g(win(a1, z1), on(a1, z1)), false);
  c.restore();
}

/** A warm pool of lamplight on a level surface (the floor, a desk) around (x, y). */
export function lightPool(st: Stage, x: number, y: number, z: number, r: number, o: { a?: number; col?: readonly [number, number, number] } = {}): void {
  const [cx, cy] = st.P(x, y, z);
  const R = r * st.s * 1.2;
  const [cr, cg, cb] = o.col ?? [255, 214, 160];
  const c = st.c;
  c.save();
  c.translate(cx, cy);
  c.scale(1, 0.58);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
  g.addColorStop(0, `rgba(${cr},${cg},${cb},${o.a ?? 0.38})`);
  g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, R, 0, TAU);
  c.fill();
  c.restore();
}

/** Soft shade where the floor meets the two back walls and where the walls meet: the room reads deeper. Draw after the walls. */
export function roomShade(st: Stage, x1: number, y1: number, h: number, o: { a?: number } = {}): void {
  const a = o.a ?? 0.16;
  const dark = `rgba(70,50,32,${a})`;
  const none = 'rgba(70,50,32,0)';
  const g = (p: Point3, q: Point3) => st.K.grad(p, q, dark, none);
  st.fill([[0, 0, 0.002], [x1, 0, 0.002], [x1, 0.5, 0.002], [0, 0.5, 0.002]], g([0, 0, 0], [0, 0.5, 0]), false);
  st.fill([[0, 0, 0.002], [0, y1, 0.002], [0.5, y1, 0.002], [0.5, 0, 0.002]], g([0, 0, 0], [0.5, 0, 0]), false);
  st.fill([[0, 0.002, 0], [x1, 0.002, 0], [x1, 0.002, 0.4], [0, 0.002, 0.4]], g([0, 0, 0], [0, 0, 0.4]), false);
  st.fill([[0.002, 0, 0], [0.002, y1, 0], [0.002, y1, 0.4], [0.002, 0, 0.4]], g([0, 0, 0], [0, 0, 0.4]), false);
  st.fill([[0, 0.002, 0], [0.6, 0.002, 0], [0.6, 0.002, h], [0, 0.002, h]], g([0, 0, 0], [0.6, 0, 0]), false);
  st.fill([[0.002, 0, 0], [0.002, 0.6, 0], [0.002, 0.6, h], [0.002, 0, h]], g([0, 0, 0], [0, 0.6, 0]), false);
}

/** A low sling lounge chair on a white frame, facing +x or +y. */
export function slingChair(st: Stage, x: number, y: number, o: { face?: 'x' | 'y'; col?: Paint } = {}): void {
  const col = st.paint(o.col, '#CFC3AE');
  const fx = o.face !== 'y';
  st.add(x, y, () => {
    st.shadowR(x - 0.3, y - 0.3, 0.6, 0.6, { h: 0.5, a: 0.14 });
    const frame = st.col.white;
    const lw = W(st, 30);
    const P = (u: number, v: number, z: number): Point3 => (fx ? [x + u, y + v, z] : [x + v, y + u, z]);
    for (const v of [-0.28, 0.28]) st.pline([P(0.3, v, 0), P(0.2, v, 0.34), P(-0.3, v, 0.7), P(-0.32, v, 0), P(0.3, v, 0)], frame, lw);
    st.fill([P(0.22, -0.27, 0.3), P(0.22, 0.27, 0.3), P(-0.28, 0.27, 0.66), P(-0.28, -0.27, 0.66)], col);
  });
}

/** A bistro chair of powder-coated metal. */
export function bistroChair(st: Stage, x: number, y: number, o: { col?: Paint; back?: 'N' | 'W' | 'S' | 'E' } = {}): void {
  const col = st.paint(o.col, '#E3A497');
  st.add(x, y, () => {
    st.shadowR(x - 0.2, y - 0.2, 0.4, 0.4, { h: 0.4, a: 0.14 });
    for (const [dx, dy] of [[-0.18, -0.18], [0.18, -0.18], [0.18, 0.18], [-0.18, 0.18]]) st.line([x + dx, y + dy, 0], [x + dx, y + dy, 0.44], col, W(st, 30));
    st.rbox(x - 0.2, y - 0.2, 0.44, 0.4, 0.4, 0.03, 0.05, col);
    const b = o.back ?? 'N';
    const bk: [number, number, number, number] = b === 'N' ? [x - 0.2, y - 0.22, 0.4, 0.03] : b === 'S' ? [x - 0.2, y + 0.19, 0.4, 0.03] : b === 'W' ? [x - 0.22, y - 0.2, 0.03, 0.4] : [x + 0.19, y - 0.2, 0.03, 0.4];
    st.box(bk[0], bk[1], 0.62, bk[2], bk[3], 0.2, col);
  });
}

/** Festoon lights along a path, sagging between its points, bulbs in turn of the given colours. */
export function festoon(st: Stage, pts: readonly Point3[], o: { cols?: readonly Paint[]; sag?: number; n?: number } = {}): void {
  const cols = (o.cols ?? ['#FFF2D6']).map((p) => st.paint(p, '#FFF2D6'));
  const [mx, my] = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  st.add(
    mx,
    my,
    () => {
      let k = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const seg: Point3[] = [];
        const n = o.n ?? 8;
        for (let j = 0; j <= n; j++) {
          const t = j / n;
          seg.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - (o.sag ?? 0.12) * Math.sin(t * Math.PI)]);
        }
        st.pline(seg, st.col.graphite, W(st, 120));
        for (const p of seg.slice(1)) st.sph(p[0], p[1], p[2] - 0.03, 0.035, cols[k++ % cols.length]);
      }
    },
    2,
  );
}

/** A fence along a line (x = at for 'X', y = at for 'Y'), between a0 and a1: vertical boards, or horizontal ones between posts (`boards: 'h'`). */
export function fence(st: Stage, side: Side, at: number, a0: number, a1: number, h: number, o: { col?: Paint; boards?: 'v' | 'h' } = {}): void {
  const col = st.paint(o.col, '#B9A58C');
  const q = quad(side);
  st.fill(q(a0, a1, 0, h, at), col);
  const pt = onWall(side, at + 0.002);
  if (o.boards === 'h') {
    for (let z = 0.14, i = 0; z < h; z += 0.14, i++) {
      st.fill(q(a0, a1, z - 0.14, z, at + 0.001), mix(col, i % 3 ? '#FFFFFF' : '#6E6458', 0.06 + hsh(i * 3.3) * 0.08), false);
      st.line(pt(a0, z), pt(a1, z), dk(col, 0.16), W(st, 110));
    }
    for (let a = a0 + 0.9; a < a1; a += 1.8) st.fill(q(a - 0.04, a + 0.04, 0, h + 0.04, at + 0.004), dk(col, 0.1));
    return;
  }
  for (let a = a0 + 0.12; a < a1; a += 0.12) st.line(pt(a, 0), pt(a, h), dk(col, 0.14), W(st, 110));
  st.line(pt(a0, h * 0.85), pt(a1, h * 0.85), dk(col, 0.2), W(st, 40));
}

/* ---------- more from the photographs: a framed lounge chair, a cone lamp, a desk corner, a dining chair, garden details ---------- */

type Back = 'N' | 'S' | 'E' | 'W';
/** A turn for pieces drawn in their own terms: u across, v from front (-) to back (+); `back` is the side their back is on. */
const facing = (x: number, y: number, b: Back) => (u: number, v: number): Pt2 => (b === 'N' ? [x + u, y - v] : b === 'S' ? [x - u, y + v] : b === 'E' ? [x + v, y + u] : [x - v, y - u]);
const rectOf = (P: (u: number, v: number) => Pt2, u0: number, v0: number, u1: number, v1: number): [number, number, number, number] => {
  const [ax, ay] = P(u0, v0);
  const [bx, by] = P(u1, v1);
  return [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
};

/** A lounge chair on a black wooden frame: open arms, a cushioned seat and back, a throw over the back. Centred on (x, y). */
export function frameArmchair(st: Stage, x: number, y: number, o: { back?: Back; frame?: Paint; col?: Paint; throwCol?: Paint } = {}): void {
  const frame = st.paint(o.frame, st.col.ink);
  const col = st.paint(o.col, st.col.cream);
  const b = o.back ?? 'N';
  const P = facing(x, y, b);
  const box = (u0: number, v0: number, u1: number, v1: number, z: number, h: number, c: string, r = 0) => {
    const [bx, by, bw, bd] = rectOf(P, u0, v0, u1, v1);
    if (r) st.rbox(bx, by, z, bw, bd, h, r, c, { soft: 0.3 });
    else st.box(bx, by, z, bw, bd, h, c);
  };
  const far = b === 'N' || b === 'W';
  const farU = b === 'N' || b === 'E' ? -1 : 1;
  st.add(x, y, () => {
    const [sx, sy, sw, sd] = rectOf(P, -0.36, -0.4, 0.36, 0.36);
    st.shadowR(sx, sy, sw, sd, { h: 0.5, a: 0.18 });
    const arm = (s: number) => {
      box(s * 0.36 - 0.025, -0.34, s * 0.36 + 0.025, -0.3, 0, 0.6, frame);
      box(s * 0.36 - 0.025, 0.28, s * 0.36 + 0.025, 0.32, 0, 0.5, frame);
      box(s * 0.36 - 0.03, -0.4, s * 0.36 + 0.03, 0.3, 0.58, 0.035, frame);
      box(s * 0.36 - 0.015, -0.32, s * 0.36 + 0.015, 0.3, 0.2, 0.03, frame);
    };
    const back = () => {
      box(-0.33, 0.3, 0.33, 0.34, 0.3, 0.62, frame);
      box(-0.3, 0.18, 0.3, 0.3, 0.44, 0.5, col, 0.05);
      box(-0.24, 0.16, 0.24, 0.32, 0.6, 0.4, st.paint(o.throwCol, st.col.white), 0.04);
    };
    arm(farU);
    if (far) back();
    box(-0.33, -0.34, 0.33, 0.28, 0.26, 0.05, frame);
    box(-0.31, -0.36, 0.31, 0.26, 0.31, 0.13, col, 0.05);
    if (!far) back();
    arm(-farU);
  });
}

/** A floor lamp: a tall tapering linen cone under a wide drum shade, warm when lit. */
export function coneLamp(st: Stage, x: number, y: number, o: { h?: number; col?: Paint; shade?: Paint; lit?: boolean } = {}): void {
  const col = st.paint(o.col, st.col.linen);
  const shade = st.paint(o.shade, lt(col, 0.15));
  const h = o.h ?? 1.7;
  st.add(x, y, () => {
    st.shadowC(x, y, 0.2, { h: 0.3, a: 0.18 });
    st.cone(x, y, 0, 0.17, 0.05, h - 0.4, col);
    st.cyl(x, y, h - 0.4, 0.015, 0.08, dk(col, 0.3));
    if (o.lit) {
      lightPool(st, x, y, 0, 0.9, { a: 0.32 });
      st.halo(x, y, h - 0.25, 0.75, [255, 210, 150], 0.4);
    }
    st.cyl(x, y, h - 0.34, 0.27, 0.32, o.lit ? mix(shade, '#FFE2B0', 0.35) : shade, { topFill: o.lit ? '#FFF4DE' : lt(shade, 0.3) });
  });
}

/** A white pegboard on a back wall with a few things hung on it. */
export function pegboard(st: Stage, side: Side, a0: number, a1: number, z0: number, z1: number, o: { col?: Paint } = {}): void {
  const C = st.col;
  const col = st.paint(o.col, C.white);
  const Q = quad(side);
  const R = circW(side);
  st.wallShadow(Q(a0 + 0.02, a1 + 0.02, z0 - 0.02, z1 - 0.02, 0.012), 0.14);
  st.fill(Q(a0, a1, z0, z1, 0.025), col);
  for (let a = a0 + 0.04; a < a1 - 0.02; a += 0.05) for (let z = z0 + 0.04; z < z1 - 0.02; z += 0.05) st.fill(R(a, z, 0.006, 0.026), dk(col, 0.2), false);
  const wa = a1 - a0;
  const wz = z1 - z0;
  st.fill(Q(a0 + wa * 0.12, a0 + wa * 0.32, z0 + wz * 0.08, z0 + wz * 0.3, 0.05), C.blue);
  st.fill(Q(a0 + wa * 0.55, a0 + wa * 0.85, z0 + wz * 0.1, z0 + wz * 0.26, 0.05), '#3E5C86');
  st.fill(R(a0 + wa * 0.3, z0 + wz * 0.72, 0.045, 0.06), C.sage);
  st.fill(R(a0 + wa * 0.3, z0 + wz * 0.72, 0.015, 0.061), dk(C.sage, 0.3));
  st.fill(Q(a0 + wa * 0.62, a0 + wa * 0.7, z0 + wz * 0.45, z0 + wz * 0.85, 0.045), C.ink);
  st.fill(Q(a0 + wa * 0.78, a0 + wa * 0.84, z0 + wz * 0.5, z0 + wz * 0.8, 0.045), C.coral);
}

/** A small egg-shaped speaker on a little stand. */
export function eggSpeaker(st: Stage, x: number, y: number, z: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, '#F1E8E2');
  st.cyl(x, y, z, 0.035, 0.03, st.col.graphite);
  st.sph(x, y, z + 0.1, 0.075, col);
  st.sph(x + 0.03, y + 0.03, z + 0.1, 0.03, st.col.graphite);
}

/** A table lamp: a ribbed amber glass globe on a brass base, glowing when lit. */
export function ribbedLamp(st: Stage, x: number, y: number, z: number, o: { lit?: boolean } = {}): void {
  st.cyl(x, y, z, 0.07, 0.07, '#B8914A');
  if (o.lit) {
    lightPool(st, x, y, z, 0.45, { a: 0.4 });
    st.halo(x, y, z + 0.17, 0.4, [255, 200, 130], 0.45);
  }
  st.sph(x, y, z + 0.17, 0.1, o.lit ? '#F4C27A' : '#D9A764');
  for (const dx of [-0.06, -0.02, 0.02, 0.06]) st.line([x + dx, y + dx, z + 0.09], [x + dx, y + dx, z + 0.25], o.lit ? '#FFE3B0' : '#B8864A', W(st, 160), 0.7);
}

/** A slim white LED desk lamp: a round foot, a post and a flat head. */
export function deskLamp(st: Stage, x: number, y: number, z: number, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.white);
  st.cyl(x, y, z, 0.06, 0.02, col);
  st.line([x, y, z + 0.02], [x, y, z + 0.42], dk(col, 0.08), W(st, 30));
  st.box(x - 0.02, y - 0.02, z + 0.4, 0.04, 0.24, 0.025, col);
}

/** A round-backed dining chair of pale wood with spindles and a seat cushion. Centred on (x, y); `back` is the side its back is on. */
export function spindleChair(st: Stage, x: number, y: number, back: Back, o: { col?: Paint; seat?: Paint } = {}): void {
  const col = st.paint(o.col, st.col.oak);
  const seat = st.paint(o.seat, st.col.white);
  const dir = { N: -Math.PI / 2, S: Math.PI / 2, E: 0, W: Math.PI }[back];
  const far = back === 'N' || back === 'W';
  st.add(x, y, () => {
    st.shadowC(x, y, 0.22, { h: 0.45, a: 0.16 });
    for (const a of [0.8, 2.35, 3.9, 5.5]) st.line([x + Math.cos(a) * 0.19, y + Math.sin(a) * 0.19, 0], [x + Math.cos(a) * 0.17, y + Math.sin(a) * 0.17, 0.44], dk(col, 0.1), W(st, 34));
    const rail = () => {
      const pts: Point3[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = dir - 1.35 + (i / 12) * 2.7;
        pts.push([x + Math.cos(a) * 0.23, y + Math.sin(a) * 0.23, 0.78]);
      }
      for (let i = 0; i <= 6; i++) {
        const a = dir - 1.2 + (i / 6) * 2.4;
        st.line([x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, 0.46], [x + Math.cos(a) * 0.23, y + Math.sin(a) * 0.23, 0.78], col, W(st, 60));
      }
      st.pline(pts, col, W(st, 22));
    };
    if (far) rail();
    st.prism(circ(x, y, 0.22, 20), 0.42, 0.04, col);
    st.prism(circ(x, y, 0.19, 20), 0.46, 0.06, seat, { soft: 0.5 });
    if (!far) rail();
  });
}

/**
 * A garden bench of white metal tube with a seat cushion, in the rectangle (x, y, w, d); `back` is the side its back is on
 * (N, the far y side, by default; W or E put it along y, facing across x).
 */
export function metalBench(st: Stage, x: number, y: number, w: number, d: number, o: { back?: Back; frame?: Paint; cushion?: Paint; pillow?: Paint } = {}): void {
  const frame = st.paint(o.frame, st.col.white);
  const cushion = st.paint(o.cushion, '#CFC6B8');
  const b = o.back ?? 'N';
  const alongX = b === 'N' || b === 'S';
  const L = alongX ? w : d;
  const D = alongX ? d : w;
  // u along the bench (0 to L), v from its back (0) to its front (D)
  const P = (u: number, v: number, z: number): Point3 =>
    b === 'N' ? [x + u, y + v, z] : b === 'S' ? [x + u, y + d - v, z] : b === 'W' ? [x + v, y + u, z] : [x + w - v, y + u, z];
  const far = b === 'N' || b === 'W';
  st.add(x + w / 2, y + d / 2, () => {
    st.shadowR(x, y, w, d, { h: 0.5, a: 0.16 });
    const lw = W(st, 28);
    const back = () => {
      for (const z of [0.62, 0.85]) st.line(P(0.03, 0.03, z), P(L - 0.03, 0.03, z), frame, lw);
      for (let u = 0.15; u < L - 0.1; u += 0.12) st.line(P(u, 0.03, 0.36), P(u, 0.03, 0.85), frame, lw * 0.7);
    };
    if (far) back();
    for (const u of [0.03, L - 0.03]) {
      st.pline([P(u, D - 0.03, 0), P(u, D - 0.03, 0.62), P(u, 0.03, 0.62), P(u, 0.03, 0)], frame, lw);
      st.line(P(u, 0.03, 0.62), P(u, 0.03, 0.85), frame, lw);
      st.line(P(u, D - 0.03, 0.36), P(u, 0.03, 0.36), frame, lw);
    }
    st.line(P(0.03, 0.03, 0.36), P(L - 0.03, 0.03, 0.36), frame, lw);
    const [cx, cy] = [Math.min(P(0.06, 0.05, 0)[0], P(L - 0.06, D - 0.03, 0)[0]), Math.min(P(0.06, 0.05, 0)[1], P(L - 0.06, D - 0.03, 0)[1])];
    st.rbox(cx, cy, 0.37, alongX ? L - 0.12 : D - 0.08, alongX ? D - 0.08 : L - 0.12, 0.09, 0.04, cushion, { soft: 0.4 });
    if (o.pillow) {
      const p = P(L * 0.62, 0.06, 0);
      st.rbox(alongX ? p[0] : p[0] - (b === 'E' ? 0.12 : 0), alongX ? p[1] - (b === 'S' ? 0.12 : 0) : p[1], 0.46, alongX ? 0.34 : 0.12, alongX ? 0.12 : 0.34, 0.3, 0.05, st.paint(o.pillow, st.col.coralLight), { soft: 0.4 });
    }
    st.line(P(0.03, D - 0.03, 0.36), P(L - 0.03, D - 0.03, 0.36), frame, lw);
    if (!far) back();
  });
}

/** A patch of Portuguese tiles on the ground: white, each with a blue four-petal motif in a ring, 0.2 m apart. */
export function azulejos(st: Stage, x0: number, y0: number, x1: number, y1: number, o: { blue?: Paint; step?: number } = {}): void {
  const blue = st.paint(o.blue, '#2F5C9A');
  const step = o.step ?? 0.2;
  const z = 0.004;
  st.fill([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], '#F4F1EA');
  const ring = (cx: number, cy: number, r: number, n = 16): Point3[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r, z + 0.001] as Point3);
  for (let x = x0; x < x1 - 0.01; x += step)
    for (let y = y0; y < y1 - 0.01; y += step) {
      const cx = x + step / 2;
      const cy = y + step / 2;
      st.pline([...ring(cx, cy, step * 0.4), ring(cx, cy, step * 0.4)[0]], blue, W(st, 160));
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + TAU / 8;
        st.fill(ring(cx + Math.cos(a) * step * 0.17, cy + Math.sin(a) * step * 0.17, step * 0.1, 10), blue, false);
      }
      st.fill(ring(cx, cy, step * 0.05, 8), '#E0A43A', false);
      for (const [ax, ay] of [[x, y], [x + step, y], [x, y + step], [x + step, y + step]]) st.fill([[ax - 0.025, ay, z + 0.001], [ax, ay - 0.025, z + 0.001], [ax + 0.025, ay, z + 0.001], [ax, ay + 0.025, z + 0.001]], blue, false);
      st.line([x, y, z + 0.002], [x + step, y, z + 0.002], '#D9D4CA', W(st, 200));
      st.line([x, y, z + 0.002], [x, y + step, z + 0.002], '#D9D4CA', W(st, 200));
    }
}

/** Icicle fairy lights hanging from a line (under a roof edge): strands of warm points of uneven length. */
export function icicles(st: Stage, a: Point3, b: Point3, o: { step?: number; drop?: number } = {}): void {
  const step = o.step ?? 0.1;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  st.add(
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    () => {
      st.line(a, b, st.col.graphite, W(st, 140), 0.6);
      for (let s = 0, i = 0; s <= L; s += step, i++) {
        const t = s / L;
        const p: Point3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        const drop = (o.drop ?? 0.35) * (0.35 + hsh(i * 2.7) * 0.65);
        st.line(p, [p[0], p[1], p[2] - drop], st.col.graphite, W(st, 200), 0.5);
        for (let z = 0.04; z <= drop; z += 0.07) st.sph(p[0], p[1], p[2] - z, 0.012, '#FFE7B5');
      }
      st.halo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] - 0.15, L * 0.35, [255, 214, 150], 0.2);
    },
    0.3,
  );
}

/** A clam-shell sandpit in pink plastic, closed. */
export function shellSandbox(st: Stage, x: number, y: number, r = 0.38, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, '#E8B3B5');
  st.add(x, y, () => {
    st.shadowC(x, y, r, { h: 0.2, a: 0.16 });
    const pts: Pt2[] = Array.from({ length: 40 }, (_, i) => {
      const a = Math.PI + (i / 39) * Math.PI;
      const k = 1 + 0.06 * Math.abs(Math.sin(a * 6));
      return [x + Math.cos(a) * r * k, y + 0.1 + Math.sin(a) * r * k];
    });
    st.prism([...pts, [x + r * 0.3, y + 0.14], [x - r * 0.3, y + 0.14]], 0, 0.16, col, { soft: 0.4 });
    for (let i = 1; i < 8; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      st.line([x, y + 0.1, 0.161], [x + Math.cos(a) * r * 0.95, y + 0.1 + Math.sin(a) * r * 0.95, 0.161], dk(col, 0.12), W(st, 70));
    }
  });
}

/** A pumpkin on the ground. */
export function pumpkin(st: Stage, x: number, y: number, r = 0.1, o: { col?: Paint } = {}): void {
  const col = st.paint(o.col, '#E07A3A');
  st.add(x, y, () => {
    st.shadowC(x, y, r, { h: 0.1, a: 0.16 });
    st.sph(x - r * 0.4, y, r * 0.75, r * 0.75, dk(col, 0.08));
    st.sph(x + r * 0.4, y, r * 0.75, r * 0.75, dk(col, 0.04));
    st.sph(x, y + r * 0.2, r * 0.8, r * 0.8, col);
    st.line([x, y + r * 0.2, r * 1.5], [x + 0.02, y + r * 0.2, r * 1.85], '#6B7A3E', W(st, 30));
  });
}
