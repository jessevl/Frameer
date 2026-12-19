/**
 * @file useAutoSave.test.ts
 * @description The debounced save, the save on demand, and the returned last-save time, which follows each save.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAutoSave } from './useAutoSave';

describe('useAutoSave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('starts with the mount time and saves once a second after the last change', () => {
    const onSave = vi.fn();
    const onSaveComplete = vi.fn();
    const mounted = Date.now();
    const { result, rerender } = renderHook((props: { hasChanges: boolean }) => useAutoSave({ onSave, onSaveComplete, ...props }), {
      initialProps: { hasChanges: false },
    });
    expect(result.current.lastSaveTime).toBe(mounted);
    rerender({ hasChanges: true });
    act(() => vi.advanceTimersByTime(999));
    expect(onSave).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSaveComplete).toHaveBeenCalledTimes(1);
    expect(result.current.lastSaveTime).toBe(mounted + 1000);
  });

  it('saves at once on triggerSave with the newest onSave', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook((props: { onSave: () => void }) => useAutoSave({ hasChanges: true, ...props }), {
      initialProps: { onSave: first },
    });
    rerender({ onSave: second });
    vi.advanceTimersByTime(250);
    act(() => result.current.triggerSave());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(result.current.lastSaveTime).toBe(new Date('2026-01-01T10:00:00.250Z').getTime());
  });
});
