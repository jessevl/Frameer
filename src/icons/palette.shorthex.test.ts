/**
 * @file palette.shorthex.test.ts
 * @description Short hex from a minified stylesheet (`#fff` for `#FFFFFF`) mixes and parses like the long form, so the
 * clay pictures do not turn black in a production build.
 */
import { describe, expect, it } from 'vitest';
import { paletteFrom } from '../clay/clayPalette';
import { rgbaOf } from '../clay/house/render';
import { longHex, mix } from './palette';

describe('short hex', () => {
  it('expands #abc and leaves the rest', () => {
    expect(longHex('#fff')).toBe('#FFFFFF');
    expect(longHex('#a1b')).toBe('#AA11BB');
    expect(longHex('#F7F5F2')).toBe('#F7F5F2');
    expect(longHex('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
  });
  it('mixes as hex', () => {
    expect(mix('#fff', '#000000', 0.5)).toBe('#808080');
    expect(mix('#FFFFFF', '#000', 0.5)).toBe('#808080');
  });
  it('parses for the render modes', () => {
    expect(rgbaOf('#fff')).toEqual([255, 255, 255, 1]);
  });
  it('reads the clay palette in long form', () => {
    const tokens: Record<string, string> = { '--clay-0': '#fff', '--coral': '#f60' };
    const pal = paletteFrom((n) => tokens[n] ?? '', false);
    expect(pal.g[0]).toBe('#FFFFFF');
    expect(pal.coral).toBe('#FF6600');
  });
});
