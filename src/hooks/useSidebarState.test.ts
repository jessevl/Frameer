/**
 * @file useSidebarState.test.ts
 * @description The sidebar drawer: always shown on the desktop layout, and closed again when a tablet turns from the
 * desktop layout (landscape) to the drawer layout (portrait).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSidebarState } from './useMobileDetection';

let landscape = false;
const rotate = (to: 'landscape' | 'portrait') =>
  act(() => {
    landscape = to === 'landscape';
    window.dispatchEvent(new Event('orientationchange'));
  });

describe('useSidebarState', () => {
  const originalMatchMedia = window.matchMedia;
  beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)');
    // jsdom has no maxTouchPoints; a tablet needs touch.
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 });
    window.matchMedia = ((query: string) => ({
      matches: query === '(orientation: landscape)' && landscape,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (navigator as { maxTouchPoints?: number }).maxTouchPoints;
    window.matchMedia = originalMatchMedia;
    landscape = false;
  });

  it('opens as a drawer in portrait, shows on the desktop layout, and comes back closed after turning', () => {
    const { result } = renderHook(() => useSidebarState());
    expect(result.current[0]).toBe(false);
    act(() => result.current[2]());
    expect(result.current[0]).toBe(true);
    rotate('landscape');
    expect(result.current[0]).toBe(true);
    rotate('portrait');
    expect(result.current[0]).toBe(false);
  });

  it('keeps the drawer open while the layout stays the same', () => {
    const { result } = renderHook(() => useSidebarState());
    act(() => result.current[2]());
    rotate('portrait');
    expect(result.current[0]).toBe(true);
  });
});
