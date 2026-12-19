/**
 * @file pictureKit.test.ts
 * @description The picture helpers on top of the clay kit, pinned call by call with a recording canvas: the shapes (cone, circles at both steps, path or filled, extrude, rounded and turned rectangles, roof, sub), the draw helpers (dot, flame and its flat form, steam and its still option, the shadowless clay) and the picture hues (from the table, flat, from the tokens). A change in these values changes every picture the apps draw.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { recorder } from '../test/recordingCanvas';
import { HUE_NAMES } from '../lib/hues';
import { longHex } from '../icons/palette';
import { Clay, material } from './clay';
import { paletteFrom } from './clayPalette';
import { clayHue, clayHueTone, clayHuesFrom } from './clayHue';
import { FlatClay, clayFor, dot, dusk, flame, lateOf, steam } from './draw';
import { circleX, circleXPath, circleXPoints, circleY, circleYPath, circleYPoints, cone, extrude, rect, rectAt, roof, rounded, sub } from './shapes';

const GREYS = ['#FBFAF8', '#F4F1EC', '#EBE6DF', '#E0DBD3', '#C9C2B8', '#A39C92', '#7D766D', '#57514A', '#2E2A26'];
const TOKENS: Record<string, string> = { '--clay-top': '0.42', '--clay-side': '0.1', '--clay-shade': '60, 40, 20', '--clay-warm': '60, 40, 20', '--coral': '#E5674F', '--clay-coral-light': '#F2A08F', '--coral-strong': '#A39C92' };
const read = (name: string) => TOKENS[name] ?? (name.startsWith('--clay-') ? (GREYS[Number(name.slice(7))] ?? '') : '');
const pal = paletteFrom(read, false);
const dark = paletteFrom(read, true);

function drawn(draw: (K: Clay) => void, K0 = (c: CanvasRenderingContext2D) => new Clay(c, 0, 0, 10, pal)): string[] {
  const r = recorder();
  draw(K0(r.ctx));
  return r.log;
}

describe('shapes', () => {
  it('a cone shades left to right from its material', () => {
    expect(drawn((K) => cone(K, 0, 0, 0, 1, 2, '#8C857D'))).toEqual([
      'createLinearGradient(-12.247,0,12.247,0)',
      'grad0.stop(0,#8C857D)',
      'grad0.stop(1,#7E7871)',
      'beginPath()',
      'moveTo(0,-20)',
      'lineTo(-12.247,0)',
      'ellipse(0,0,12.247,7.071,0,3.141592653589793,0,true)',
      'closePath()',
      'fillStyle=grad0',
      'fill()',
    ]);
  });

  it('circles have 32 points by default and 40 at Yard’s step', () => {
    expect(circleYPoints(0, 0, 0, 1)).toHaveLength(32);
    expect(circleXPoints(0, 0, 0, 1)).toHaveLength(32);
    expect(circleYPoints(0, 0, 0, 1, Math.PI / 20)).toHaveLength(40);
    expect(circleYPoints(1, 2, 3, 1)[0]).toEqual([2, 2, 3]);
    expect(circleXPoints(1, 2, 3, 1)[0]).toEqual([1, 3, 3]);
  });

  it('a circle path is only a path; a filled circle fills it', () => {
    const path = drawn((K) => circleYPath(K, 0, 0, 0, 1, Math.PI / 20));
    expect(path.filter((l) => l.startsWith('lineTo'))).toHaveLength(39);
    expect(path.some((l) => l.startsWith('fill'))).toBe(false);
    expect(drawn((K) => circleXPath(K, 0, 0, 0, 1)).filter((l) => l.startsWith('lineTo'))).toHaveLength(31);
    expect(drawn((K) => circleY(K, 0, 0, 0, 1, '#123456')).slice(-2)).toEqual(['fillStyle="#123456"', 'fill()']);
    expect(drawn((K) => circleX(K, 0, 0, 0, 1, '#123456', Math.PI / 20)).filter((l) => l.startsWith('lineTo'))).toHaveLength(39);
  });

  it('extrude draws the faces toward the viewer and a top of the material or the given colour', () => {
    const log = drawn((K) => extrude(K, rect(0, 0, 1, 1), 0, 1, '#A0714F'));
    const fills = log.filter((l) => l.startsWith('fillStyle'));
    expect(fills).toHaveLength(3);
    expect(fills[2]).toBe(`fillStyle="${material('#A0714F', pal).t}"`);
    expect(fills[2]).toBe('fillStyle="#C8AD99"');
    expect(drawn((K) => extrude(K, rect(0, 0, 1, 1), 0, 1, '#A0714F', '#FFFFFF')).filter((l) => l.startsWith('fillStyle')).slice(-1)[0]).toBe('fillStyle="#FFFFFF"');
  });

  it('outlines: rounded has five points a corner; rect turns; rectAt lifts', () => {
    expect(rounded(0, 0, 1, 1, 0.2)).toHaveLength(20);
    expect(rounded(0, 0, 1, 0.5, 0.2)[0]).toEqual([1, 0.3]);
    expect(rect(0, 0, 1, 2)).toEqual([[-1, -2], [1, -2], [1, 2], [-1, 2]]);
    const turned = rect(0, 0, 1, 0, Math.PI / 2);
    expect(turned[1]?.[0]).toBeCloseTo(0);
    expect(turned[1]?.[1]).toBeCloseTo(1);
    expect(rectAt(0, 0, 3, 1, 2)[2]).toEqual([1, 2, 3]);
  });

  it('a roof keeps its four colours', () => {
    const log = drawn((K) => roof(K, 0, 0, 0, 1, 1, 1, '#CC4B3E', '#EFEDEA'));
    expect(log.filter((l) => l.startsWith('fillStyle') || l.startsWith('strokeStyle'))).toEqual(['fillStyle="#D37A71"', 'fillStyle="#D7D5D3"', 'fillStyle="#CC4B3E"', 'strokeStyle="#ECBBB6"']);
  });

  it('sub draws at a point, at a fraction of the scale', () => {
    const K = new Clay(recorder().ctx, 100, 50, 20, pal);
    const small = sub(K, 1, 0, 0, 0.5);
    expect([small.ox, small.oy]).toEqual(K.p(1, 0, 0));
    expect(small.s).toBe(10);
    expect(small.pal).toBe(pal);
  });
});

describe('draw', () => {
  it('a dot', () => {
    expect(drawn((K) => dot(K.c, 1, 2, 3, '#fff'))).toEqual(['beginPath()', 'arc(1,2,3,0,6.283185307179586)', 'fillStyle="#fff"', 'fill()']);
  });

  it('a flame in coral with a light core, leaning with t', () => {
    const log = drawn((K) => flame(K.c, 10, 20, 14, 1234, K.pal));
    expect(log).toContain('rotate(0.018390330463286357)');
    expect(log.filter((l) => l.startsWith('fillStyle'))).toEqual(['fillStyle="#E5674F"', 'fillStyle="#FAD9D2"']);
    expect(drawn((K) => flame(K.c, 10, 20, 14, 0, K.pal))).toContain('rotate(0)');
  });

  it('a flat flame: paper white, a dark outline, never moving', () => {
    expect(drawn((K) => flame(K.c, 10, 20, 14, 1234, K.pal, true))).toEqual([
      'save()',
      'translate(10,20)',
      'beginPath()',
      'moveTo(0,-14)',
      'bezierCurveTo(5.88,-5.6000000000000005,5.88,0,0,0)',
      'bezierCurveTo(-5.88,0,-5.88,-5.6000000000000005,0,-14)',
      'fillStyle="#FBFAF8"',
      'fill()',
      'strokeStyle="#2E2A26"',
      'lineWidth=1.2',
      'stroke()',
      'restore()',
    ]);
  });

  it('steam: two wisps; a still frame shows them unless hideWhenStill', () => {
    const moving = drawn((K) => steam(K, 0, 0, 0, 500));
    expect(moving.filter((l) => l === 'stroke()')).toHaveLength(2);
    expect(moving.slice(0, 3)).toEqual([`strokeStyle="${GREYS[4]}"`, 'lineWidth=1.3', 'globalAlpha=0.7']);
    expect(moving[moving.length - 1]).toBe('globalAlpha=1');
    expect(drawn((K) => steam(K, 0, 0, 0, 0)).filter((l) => l === 'stroke()')).toHaveLength(2);
    expect(drawn((K) => steam(K, 0, 0, 0, 0, { hideWhenStill: true }))).toEqual([]);
    expect(drawn((K) => steam(K, 0, 0, 0, 500, { hideWhenStill: true }))).toEqual(moving);
  });

  it('dusk: nothing by day; the evening and night tints, Yard’s night by default and Lighthouse’s when asked', () => {
    const tint = (late: Parameters<typeof dusk>[1], dark: boolean, o?: Parameters<typeof dusk>[3]) => {
      const r = recorder();
      (r.ctx as unknown as { canvas: { width: number; height: number } }).canvas = { width: 120, height: 80 };
      dusk(r.ctx, late, dark, o);
      return r.log.filter((l) => l.startsWith('fillStyle') || l.startsWith('fillRect') || l.startsWith('globalComposite'));
    };
    expect(tint(null, false)).toEqual([]);
    expect(tint('evening', false)).toEqual(['globalCompositeOperation="source-atop"', 'fillStyle="rgba(70,50,60,0.16)"', 'fillRect(0,0,120,80)']);
    expect(tint('evening', true)[1]).toBe('fillStyle="rgba(70,50,60,0.12)"');
    expect(tint('night', false)[1]).toBe('fillStyle="rgba(30,36,60,0.34)"');
    expect(tint('night', true)[1]).toBe('fillStyle="rgba(30,36,60,0.28)"');
    const lighthouse = { nightAlpha: { light: 0.32, dark: 0.25 } };
    expect(tint('night', false, lighthouse)[1]).toBe('fillStyle="rgba(30,36,60,0.32)"');
    expect(tint('night', true, lighthouse)[1]).toBe('fillStyle="rgba(30,36,60,0.25)"');
    expect(tint('evening', true, lighthouse)[1]).toBe('fillStyle="rgba(70,50,60,0.12)"');
    expect([lateOf(12), lateOf(19), lateOf(23)]).toEqual([null, 'evening', 'night']);
  });

  it('the flat clay draws no shadows; clayFor picks it', () => {
    expect(drawn((K) => K.shadow(0, 0, 0, 1), (c) => new FlatClay(c, 0, 0, 10, pal))).toEqual([]);
    expect(drawn((K) => K.shadow(0, 0, 0, 1)).length).toBeGreaterThan(0);
    const r = recorder();
    expect(clayFor(r.ctx, 1, 2, 3, pal, true)).toBeInstanceOf(FlatClay);
    const plain = clayFor(r.ctx, 1, 2, 3, pal);
    expect(plain).not.toBeInstanceOf(FlatClay);
    expect([plain.ox, plain.oy, plain.s]).toEqual([1, 2, 3]);
  });
});

describe('picture hues', () => {
  it('mixes a hue toward the greys, less in dark', () => {
    expect(clayHue('teal', pal)).toEqual({ fill: '#D6EFEE', stroke: '#2A9690', mid: '#61ABA4', soft: '#A6D6D4' });
    expect(clayHue('teal', { ...pal, dark: true })).toEqual({ fill: '#173332', stroke: '#5CC2BB', mid: '#7DC8C1', soft: '#2A5B58' });
    expect(clayHueTone('#D6EFEE', '#2A9690', pal)).toEqual(clayHue('teal', pal));
  });

  it('is the clay greys when flat', () => {
    expect(clayHue('red', pal, true)).toEqual({ fill: GREYS[0], stroke: GREYS[6], mid: GREYS[4], soft: GREYS[2] });
  });

  it('reads the same colours from the tokens as from the table', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../styles/hues.css'), 'utf8');
    const [lightCss = '', darkCss = ''] = css.split('.dark {');
    const tokens = (block: string) => (name: string) => longHex(new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim() ?? '');
    const light = clayHuesFrom(tokens(lightCss), pal);
    const darkHues = clayHuesFrom(tokens(darkCss), dark);
    for (const name of HUE_NAMES) {
      expect(light[name]).toEqual(clayHue(name, pal));
      expect(darkHues[name]).toEqual(clayHue(name, dark));
    }
  });
});
