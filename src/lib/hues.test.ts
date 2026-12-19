/**
 * @file hues.test.ts
 * @description Tests the ten-hue table: text on fill passes 4.5:1 in both themes, styles/hues.css mirrors the table (every token, light and dark), stored legacy colors map to a hue, and new options take hues in a fixed order.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HUES, HUE_NAMES, HUE_OPTIONS, contrastRatio, hueAt, hueChipStyle, hueVar, isHueName, nextHue, strokeOf, toHue } from './hues';

const css = readFileSync(resolve(import.meta.dirname, '../styles/hues.css'), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  return css.slice(start, css.indexOf('\n}', start));
}

describe('hue table', () => {
  it('has the ten named hues in the fixed order, none of them coral', () => {
    expect(HUE_NAMES).toEqual(['gray', 'brown', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'red']);
    expect(HUES.map((h) => h.name)).toEqual([...HUE_NAMES]);
    expect(isHueName('coral')).toBe(false);
    expect(isHueName('teal')).toBe(true);
  });

  it('keeps the picked colour values', () => {
    expect(HUES.find((h) => h.name === 'teal')).toEqual({
      name: 'teal',
      label: 'Teal',
      light: { fill: '#D6EFEE', stroke: '#2A9690', ink: '#135955', mark: 'rgba(60,190,185,.26)' },
      dark: { fill: '#173332', stroke: '#5CC2BB', ink: '#B7E8E4', mark: 'rgba(60,190,185,.26)' },
    });
  });

  it('names steps as CSS variable references', () => {
    expect(hueVar('blue', 'ink')).toBe('var(--hue-blue-ink)');
    expect(hueChipStyle('red')).toEqual({ background: 'var(--hue-red-fill)', color: 'var(--hue-red-ink)' });
    expect(HUE_OPTIONS[0]).toEqual({ value: 'gray', label: 'Gray', fill: 'var(--hue-gray-fill)', stroke: 'var(--hue-gray-stroke)' });
    expect(HUE_OPTIONS).toHaveLength(10);
  });

  it.each(HUES.map((h) => [h.name, h] as const))('%s: text on fill is at least 4.5:1 in light and dark', (_name, hue) => {
    expect(contrastRatio(hue.light.ink, hue.light.fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(hue.dark.ink, hue.dark.fill)).toBeGreaterThanOrEqual(4.5);
  });

  it('is mirrored by hues.css', () => {
    const light = block(':root');
    const dark = block('.dark');
    for (const h of HUES) {
      for (const step of ['fill', 'stroke', 'ink', 'mark'] as const) {
        expect(light).toContain(`--hue-${h.name}-${step}: ${h.light[step]};`);
      }
      for (const step of ['fill', 'stroke', 'ink'] as const) {
        expect(dark).toContain(`--hue-${h.name}-${step}: ${h.dark[step]};`);
      }
    }
  });
});

describe('toHue', () => {
  it('returns hue names as they are and reads legacy names', () => {
    expect(toHue('teal')).toBe('teal');
    expect(toHue('Blue')).toBe('blue');
    expect(toHue('amber')).toBe('yellow');
    expect(toHue('violet')).toBe('purple');
    expect(toHue('slate')).toBe('gray');
  });

  it('maps hex values to the nearest hue', () => {
    expect(toHue('#ef4444')).toBe('red');
    expect(toHue('#3b82f6')).toBe('blue');
    expect(toHue('#1e1e1e')).toBe('gray');
    expect(toHue('#22c55e')).toBe('green');
    expect(toHue('rgb(217, 119, 43)')).toBe('orange');
  });

  it('gives no hue for empty or unreadable values', () => {
    expect(toHue('')).toBeNull();
    expect(toHue(undefined)).toBeNull();
    expect(toHue('not-a-color')).toBeNull();
  });

  it('references the stroke variable of the stored color', () => {
    expect(strokeOf('#ef4444')).toBe('var(--hue-red-stroke)');
    expect(strokeOf('')).toBeUndefined();
  });
});

describe('nextHue', () => {
  it('walks the fixed order, never random', () => {
    expect(nextHue([])).toBe('gray');
    expect(nextHue(['gray'])).toBe('brown');
    expect(nextHue(['a', 'b', 'c'])).toBe('yellow');
    expect(nextHue(new Array<string>(10).fill('x'))).toBe('gray');
  });

  it('hueAt wraps', () => {
    expect(hueAt(10)).toBe('gray');
    expect(hueAt(-1)).toBe('red');
  });
});
