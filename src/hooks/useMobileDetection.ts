/**
 * @file useMobileDetection.ts
 * @description Responsive detection hooks for mobile, tablet, and desktop layouts
 * @app SHARED - Core responsive infrastructure
 * 
 * Provides reactive hooks that respond to viewport changes, orientation, and
 * device capabilities.
 *
 * Layout policy:
 * - Phones always use mobile layouts, regardless of orientation.
 * - Desktop devices always use desktop layouts, regardless of window width.
 * - Tablets use mobile layouts in portrait and desktop layouts in landscape.
 * - Use useIsTabletDevice() when you need tablet device detection regardless of layout.
 * 
 * Viewport breakpoints (aligned with Tailwind, retained for pure media queries):
 * - Mobile viewport: < 768px (md breakpoint)
 * - Tablet viewport: 768px - 1023px
 * - Desktop viewport: >= 1024px (lg breakpoint)
 * 
 * Usage:
 * ```tsx
 * const isMobile = useIsMobile();
 * ```
 */

import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';

// ============================================================================
// BREAKPOINTS - Single source of truth, matches tailwind.config.js
// ============================================================================

export const BREAKPOINTS = {
  xs: 480,
  sm: 640,
  md: 768,   // Mobile < md
  tablet: 768,
  lg: 1024,  // Desktop >= lg
  xl: 1280,
  '2xl': 1536,
} as const;

// ============================================================================
// MEDIA QUERY UTILITIES
// ============================================================================

/**
 * Create a media query string for minimum width
 */
const minWidth = (px: number) => `(min-width: ${px}px)`;

/**
 * Create a media query string for maximum width
 */
const maxWidth = (px: number) => `(max-width: ${px - 1}px)`;

/**
 * Create a media query string for a width range
 */
const betweenWidth = (minPx: number, maxPx: number) => 
  `(min-width: ${minPx}px) and (max-width: ${maxPx - 1}px)`;

// Predefined queries
const QUERIES = {
  mobile: maxWidth(BREAKPOINTS.md),           // < 768px
  tablet: betweenWidth(BREAKPOINTS.md, BREAKPOINTS.lg), // 768px - 1023px
  desktop: minWidth(BREAKPOINTS.lg),          // >= 1024px
  landscape: '(orientation: landscape)',
  touch: '(hover: none) and (pointer: coarse)',
  reducedMotion: '(prefers-reduced-motion: reduce)',
  darkMode: '(prefers-color-scheme: dark)',
} as const;

type NavigatorWithUserAgentData = Navigator & {
  userAgentData?: {
    mobile?: boolean;
  };
};

const subscribeToViewportChanges = (callback: () => void) => {
  window.addEventListener('resize', callback, { passive: true });
  window.addEventListener('orientationchange', callback);
  return () => {
    window.removeEventListener('resize', callback);
    window.removeEventListener('orientationchange', callback);
  };
};

const getDeviceSnapshot = () => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isLandscape: false,
      isPhone: false,
      isTablet: false,
    };
  }

  const navigatorWithUAData = navigator as NavigatorWithUserAgentData;
  const ua = (navigator.userAgent || '').toLowerCase();
  const platform = (navigator.platform || '').toLowerCase();
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  const screenWidth = window.screen?.width || window.innerWidth || 0;
  const screenHeight = window.screen?.height || window.innerHeight || 0;
  const shortestScreenSide = Math.min(screenWidth, screenHeight);
  const uaDataMobile = navigatorWithUAData.userAgentData?.mobile === true;
  const isLandscape = window.matchMedia
    ? window.matchMedia(QUERIES.landscape).matches
    : window.innerWidth > window.innerHeight;

  const isIPad = ua.includes('ipad') || (platform === 'macintel' && maxTouchPoints > 1);
  const isAndroid = ua.includes('android');
  const isAndroidPhone = isAndroid && (ua.includes('mobile') || uaDataMobile);
  const isAndroidTablet = isAndroid && !isAndroidPhone;
  const isIPhone = ua.includes('iphone') || ua.includes('ipod');
  const isWindowsPhone = ua.includes('windows phone');
  const isAmazonTablet = /silk|kindle|kfot|kftt|kfjwa|kfsowi/.test(ua);
  const isGenericTablet = /tablet|playbook/.test(ua);

  // A foldable phone's *current* physical screen can grow well past normal
  // phone dimensions once unfolded, while the OS/browser's "mobile" UA hint
  // (legacy UA string and userAgentData.mobile alike) can stay stuck on its
  // folded-state value — this has been observed specifically in installed
  // PWAs/WebAPKs, which don't always get the same live UA-CH renegotiation
  // on a fold-state change that an ordinary browser tab does. The physical
  // screen dimensions, in contrast, come straight from the OS window
  // manager via the normal resize/orientationchange events and stay
  // reliable either way, so a screen that's currently tablet-sized or
  // larger wins over a possibly-stale UA "mobile" signal.
  const isCurrentlyLargeScreen = shortestScreenSide >= BREAKPOINTS.tablet;

  const isPhone = !isCurrentlyLargeScreen && (isIPhone || isWindowsPhone || isAndroidPhone || uaDataMobile);
  const isTablet = maxTouchPoints > 0 && (
    isIPad
    || isAndroidTablet
    || isAmazonTablet
    || isGenericTablet
    || (!isPhone && shortestScreenSide >= BREAKPOINTS.tablet && shortestScreenSide < BREAKPOINTS.lg)
  );

  return {
    isLandscape,
    isPhone,
    isTablet,
  };
};

const useDeviceSnapshot = (selector: (snapshot: ReturnType<typeof getDeviceSnapshot>) => boolean): boolean => {
  const subscribe = useCallback((callback: () => void) => subscribeToViewportChanges(callback), []);
  const getSnapshot = useCallback(() => selector(getDeviceSnapshot()), [selector]);
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
};

// ============================================================================
// CORE HOOK: useMediaQuery
// ============================================================================

/**
 * Subscribe to a CSS media query with SSR-safe behavior.
 * Uses useSyncExternalStore for concurrent-safe subscriptions.
 * 
 * @param query - CSS media query string
 * @returns boolean indicating if the query matches
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (callback: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', callback);
      return () => mql.removeEventListener('change', callback);
    },
    [query]
  );

  const getSnapshot = useCallback(() => {
    return window.matchMedia(query).matches;
  }, [query]);

  const getServerSnapshot = useCallback(() => {
    // Default to mobile-first on server (most restrictive)
    return false;
  }, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// ============================================================================
// INDIVIDUAL BREAKPOINT HOOKS
// ============================================================================

/**
 * Returns true when the current device should use the mobile layout.
 * Phones always match; tablets match only in portrait.
 */
export function useIsMobile(): boolean {
  const isPhoneDevice = useIsPhoneDevice();
  const isTabletDevice = useIsTabletDevice();
  const isLandscape = useIsLandscapeOrientation();
  return isPhoneDevice || (isTabletDevice && !isLandscape);
}

/**
 * Returns true when a tablet should use the mobile layout.
 * This is tablet portrait mode, not generic tablet device detection.
 */
export function useIsTablet(): boolean {
  const isTabletDevice = useIsTabletDevice();
  const isLandscape = useIsLandscapeOrientation();
  return isTabletDevice && !isLandscape;
}

/**
 * Returns true for phone-class devices regardless of orientation.
 */
export function useIsPhoneDevice(): boolean {
  return useDeviceSnapshot((snapshot) => snapshot.isPhone);
}

/**
 * Returns true for physical tablet-class devices regardless of layout mode or viewport size.
 * This prevents narrow desktop windows from being treated as tablets.
 */
export function useIsTabletDevice(): boolean {
  return useDeviceSnapshot((snapshot) => snapshot.isTablet);
}

/**
 * Returns true when the current device is in landscape orientation.
 */
export function useIsLandscapeOrientation(): boolean {
  return useDeviceSnapshot((snapshot) => snapshot.isLandscape);
}

/**
 * Returns true when the current device should use the desktop layout.
 * Desktop devices always match; tablets match in landscape.
 */
export function useIsDesktop(): boolean {
  const isPhoneDevice = useIsPhoneDevice();
  const isTabletDevice = useIsTabletDevice();
  const isLandscape = useIsLandscapeOrientation();
  return !isPhoneDevice && (!isTabletDevice || isLandscape);
}

/**
 * Returns true when device has touch as primary input
 */
export function useIsTouch(): boolean {
  return useMediaQuery(QUERIES.touch);
}

/**
 * Returns true when user prefers reduced motion
 */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(QUERIES.reducedMotion);
}

// ============================================================================
// SIDEBAR STATE HOOK (for mobile drawer behavior)
// ============================================================================

/**
 * Manages sidebar visibility state with responsive defaults.
 * - Desktop: sidebar visible by default
 * - Mobile/Tablet: sidebar hidden by default (drawer mode)
 * 
 * @returns [isOpen, toggle, open, close]
 */
export function useSidebarState(): [
  boolean, 
  () => void, 
  () => void, 
  () => void
] {
  const isDesktop = useIsDesktop();
  const [isOpen, setIsOpen] = useState(false);

  // Auto-close sidebar when switching from desktop to mobile, while rendering (React's "adjust state when a prop
  // changes" pattern) rather than in an effect, so the drawer never shows open for a frame after the switch.
  const [wasDesktop, setWasDesktop] = useState(isDesktop);
  if (wasDesktop !== isDesktop) {
    setWasDesktop(isDesktop);
    if (!isDesktop) setIsOpen(false);
  }

  const toggle = useCallback(() => setIsOpen(prev => !prev), []);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  // On desktop, sidebar is always "open" (visible)
  const effectiveIsOpen = isDesktop ? true : isOpen;

  return [effectiveIsOpen, toggle, open, close];
}

// ============================================================================
// KEYBOARD VISIBILITY HOOK (for mobile keyboard handling)
// ============================================================================

export interface KeyboardState {
  /** Whether the virtual keyboard is visible */
  isKeyboardOpen: boolean;
  /** Height of the keyboard in pixels (0 if not visible) */
  keyboardHeight: number;
}

/**
 * Detects when the mobile virtual keyboard is open using the Visual Viewport API.
 * This is essential for positioning elements like FABs above the keyboard.
 * 
 * @returns KeyboardState object with keyboard visibility and height
 */
export function useKeyboardVisibility(): KeyboardState {
  const [keyboardState, setKeyboardState] = useState<KeyboardState>({
    isKeyboardOpen: false,
    keyboardHeight: 0,
  });
  
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) {
      return;
    }
    
    const viewport = window.visualViewport;
    
    const handleResize = () => {
      // The keyboard is considered open when the visual viewport height
      // is significantly smaller than the window height
      const windowHeight = window.innerHeight;
      const viewportHeight = viewport.height;
      const heightDiff = windowHeight - viewportHeight;
      
      // Consider keyboard open if viewport is more than 150px smaller than window
      // (accounts for address bar changes vs actual keyboard)
      const isOpen = heightDiff > 150;
      
      setKeyboardState({
        isKeyboardOpen: isOpen,
        keyboardHeight: isOpen ? heightDiff : 0,
      });
    };
    
    viewport.addEventListener('resize', handleResize);
    viewport.addEventListener('scroll', handleResize);
    
    // Initial check
    handleResize();
    
    return () => {
      viewport.removeEventListener('resize', handleResize);
      viewport.removeEventListener('scroll', handleResize);
    };
  }, []);
  
  return keyboardState;
}
