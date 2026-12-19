/**
 * @file useLatestRef.test.tsx
 * @description The latest-value ref is current for effects and handlers after each commit, and never re-runs effects.
 */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useEffect } from 'react';
import { useLatestRef } from './useLatestRef';

describe('useLatestRef', () => {
  it('holds the first value from the start and the newest value after each render', () => {
    const { result, rerender } = renderHook(({ value }) => useLatestRef(value), { initialProps: { value: 'a' } });
    const ref = result.current;
    expect(ref.current).toBe('a');
    rerender({ value: 'b' });
    expect(result.current).toBe(ref);
    expect(ref.current).toBe('b');
  });

  it('is already current when the same component’s passive effect runs', () => {
    const seen: string[] = [];
    const { rerender } = renderHook(({ value }) => {
      const ref = useLatestRef(value);
      useEffect(() => {
        seen.push(ref.current);
      });
    }, { initialProps: { value: 'a' } });
    rerender({ value: 'b' });
    expect(seen).toEqual(['a', 'b']);
  });
});
