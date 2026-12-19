/**
 * @file Toast.tsx
 * @description Toast notification system with undo support
 * 
 * Provides brief toast notifications with optional undo action
 * for destructive operations like delete, complete, etc.
 * 
 * The timer pauses while the pointer or the focus is on a toast, so an Undo is never taken from under a hand.
 * An action can show a countdown (seconds left), and the `pill` variant is Lighthouse's dark pill.
 * At most `MAX_VISIBLE_TOASTS` (3) show at once. The stack rests on the bottom edge with the newest at its top, so the screen reads newest to oldest from the top and the DOM (and so Tab) runs the same way: Tab reaches the Undo of what was just done first, then goes down the stack. An older one folds away: a plain message is dropped, but a toast whose Undo or action is still live is folded instead (hidden, its timer paused) and shows again as a slot frees, so an Undo is never lost to a burst of toasts.
 *
 * Every toast is one height on one line (48 px, `min-h-12`), both variants, on a desktop and a phone; a longer message wraps and grows. The desktop stack is up to 36 rem wide so the usual "Changed “a task title” to 105 minutes" fits one line.
 *
 * Positioning:
 * - Mobile: Bottom right (avoid FAB)
 * - Desktop: Bottom center (avoid FAB overlap)
 */
import React, { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { XIcon } from '@frameer/components/common/Icons';
import { ChromeIcon, type ChromeIconName } from './ChromeIcons';
import { useIsMobile } from '@frameer/hooks/useMobileDetection';
import { useLatestRef } from '@frameer/hooks/useLatestRef';
import { createPausableTimer, type PausableTimer } from '@frameer/lib/pausableTimer';

// ============================================================================
// TOAST STORE
// ============================================================================

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastAction {
  label: string;
  onClick: () => void;
}

export type ToastVariant = 'tinted' | 'pill';

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  /** Optional undo action */
  onUndo?: () => void;
  /** Optional custom action */
  action?: ToastAction;
  /** Duration in ms (default: 4000) */
  duration?: number;
  /** Whether the toast is dismissible */
  dismissible?: boolean;
  /** `tinted` (default) takes the type's color; `pill` is the dark pill */
  variant?: ToastVariant;
  /** Show the seconds left beside the action or Undo */
  countdown?: boolean;
}

interface ToastState {
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => string;
  removeToast: (id: string) => void;
  clearAll: () => void;
}

/** The most toasts showing at once; the rest fold away. */
export const MAX_VISIBLE_TOASTS = 3;

const hasLiveAction = (toast: ToastItem) => toast.onUndo !== undefined || toast.action !== undefined;

/** Drops the plain toasts that fell out of the newest `MAX_VISIBLE_TOASTS`; the ones with an Undo or action stay, folded. */
function foldOlder(toasts: ToastItem[]): ToastItem[] {
  const hidden = toasts.length - MAX_VISIBLE_TOASTS;
  return hidden <= 0 ? toasts : toasts.filter((toast, index) => index >= hidden || hasLiveAction(toast));
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  
  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const newToast: ToastItem = {
      ...toast,
      id,
      duration: toast.duration ?? 4000,
      dismissible: toast.dismissible ?? true,
    };
    
    // The toast's own component runs the timer, so hover and focus can pause it.
    set({ toasts: foldOlder([...get().toasts, newToast]) });
    return id;
  },
  
  removeToast: (id) => {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  
  clearAll: () => {
    set({ toasts: [] });
  },
}));

// ============================================================================
// TOAST HELPERS
// ============================================================================

/**
 * Show a success toast
 */
export function toastSuccess(message: string, onUndo?: () => void) {
  return useToastStore.getState().addToast({
    type: 'success',
    message,
    onUndo,
  });
}

/**
 * Show an error toast
 */
export function toastError(message: string) {
  return useToastStore.getState().addToast({
    type: 'error',
    message,
    duration: 6000, // Errors stay longer
  });
}

/**
 * Show a warning toast
 */
export function toastWarning(message: string) {
  return useToastStore.getState().addToast({
    type: 'warning',
    message,
  });
}

/**
 * Show an info toast
 */
export function toastInfo(message: string) {
  return useToastStore.getState().addToast({
    type: 'info',
    message,
  });
}

/**
 * Show a success toast with a custom action button
 */
export function toastSuccessWithAction(
  message: string, 
  action: { label: string; onClick: () => void }
) {
  return useToastStore.getState().addToast({
    type: 'success',
    message,
    action,
    duration: 5000, // Give user time to see and click the action
  });
}

/**
 * Show a message with one action (usually Undo), a countdown beside it and the dark pill look.
 * The toast stays 8 seconds and pauses while the pointer or the focus is on it.
 */
export function toastWithAction(
  message: string,
  action: { label: string; onClick: () => void },
  options: { duration?: number; variant?: ToastVariant; countdown?: boolean; type?: ToastType } = {},
) {
  return useToastStore.getState().addToast({
    type: options.type ?? 'success',
    message,
    action,
    duration: options.duration ?? 8000,
    variant: options.variant ?? 'pill',
    countdown: options.countdown ?? true,
  });
}

// ============================================================================
// TOAST COMPONENT
// ============================================================================

// Tinted toasts sit on an opaque paper surface with the type's color on the border and the icon, and ink for the words: a translucent tint over a blurred page left the text's contrast to whatever lay underneath (it failed on the sign-in pages in light).
const typeConfig = {
  success: {
    icon: 'checkCircle' as ChromeIconName,
    bgClass: 'bg-[var(--paper)]',
    borderClass: 'border border-[var(--color-success)]/40',
    iconClass: 'text-[var(--color-success)]',
    textClass: 'text-[var(--ink)]',
  },
  error: {
    icon: 'alertCircle' as ChromeIconName,
    bgClass: 'bg-[var(--paper)]',
    borderClass: 'border border-[var(--color-danger)]/40',
    iconClass: 'text-[var(--color-danger)]',
    textClass: 'text-[var(--ink)]',
  },
  warning: {
    icon: 'alertTriangle' as ChromeIconName,
    bgClass: 'bg-[var(--paper)]',
    borderClass: 'border border-[var(--color-warning)]/40',
    iconClass: 'text-[var(--color-warning)]',
    textClass: 'text-[var(--ink)]',
  },
  info: {
    icon: 'info' as ChromeIconName,
    bgClass: 'bg-[var(--paper)]',
    borderClass: 'border border-[var(--color-accent-emphasis)]/40',
    iconClass: 'text-[var(--color-accent-fg)]',
    textClass: 'text-[var(--ink)]',
  },
};

/** The seconds left, as wide as its first value: 10 counting down to 9 does not narrow the toast and rewrap its message. */
function Countdown({ seconds, digits }: { seconds: number; digits: number }) {
  return (
    <span aria-hidden="true" className="inline-block text-right tabular-nums opacity-70" style={{ minWidth: `${digits}ch` }}>
      {seconds}
    </span>
  );
}

interface ToastItemComponentProps {
  toast: ToastItem;
  onRemove: () => void;
  /** Folded away by the cap: not shown, and its timer waits. */
  folded?: boolean;
}

const ToastItemComponent: React.FC<ToastItemComponentProps> = ({ toast, onRemove, folded = false }) => {
  const [isExiting, setIsExiting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil((toast.duration ?? 0) / 1000));
  const timer = useRef<PausableTimer | null>(null);
  // The timer effect starts paused when the toast is folded, without restarting each time `folded` changes.
  const foldedNow = useLatestRef(folded);
  const config = typeConfig[toast.type];
  const pill = toast.variant === 'pill';
  const digits = String(Math.ceil((toast.duration ?? 0) / 1000)).length;

  const handleRemove = useCallback(() => {
    setIsExiting(true);
    setTimeout(onRemove, 150);
  }, [onRemove]);

  // The countdown runs here, not in the store, so hover and focus can pause it.
  useEffect(() => {
    if (!toast.duration || toast.duration <= 0) return;
    const t = createPausableTimer(toast.duration, handleRemove);
    timer.current = t;
    if (foldedNow.current) t.pause();
    const tick = toast.countdown ? setInterval(() => setSecondsLeft(Math.ceil(t.remaining() / 1000)), 250) : null;
    return () => {
      t.cancel();
      if (tick) clearInterval(tick);
    };
  }, [toast.duration, toast.countdown, handleRemove, foldedNow]);

  // A folded toast keeps its time until it shows again.
  useEffect(() => {
    if (folded) timer.current?.pause();
    else timer.current?.resume();
  }, [folded]);

  const handleUndo = useCallback(() => {
    toast.onUndo?.();
    handleRemove();
  }, [toast, handleRemove]);

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      data-testid="toast"
      data-variant={pill ? 'pill' : 'tinted'}
      style={folded ? { display: 'none' } : undefined}
      onPointerEnter={() => timer.current?.pause()}
      onPointerLeave={() => timer.current?.resume()}
      onFocus={() => timer.current?.pause()}
      onBlur={() => timer.current?.resume()}
      className={`
        flex min-h-12 items-center gap-3 py-1 shadow-lg backdrop-blur-sm
        ${pill ? 'rounded-full bg-[var(--ink)] pl-[18px] pr-2 text-[var(--paper)]' : `px-4 rounded-xl ${config.bgClass} ${config.borderClass}`}
        transition-all duration-150 ease-out
        ${isExiting ? 'opacity-0 translate-x-4' : 'opacity-100 translate-x-0'}
        toast-enter
      `}
    >
      {pill ? null : <ChromeIcon name={config.icon} size={18} className={config.iconClass} strokeWidth={1.75} />}
      
      {/* flex-auto, not flex-1: a zero basis left the message out of the stack's shrink-to-fit width, so on a phone a short message wrapped to four lines in a 277 px toast. */}
      <span data-testid="toast-message" className={`flex-auto text-sm font-medium ${pill ? '' : config.textClass}`}>
        {toast.message}
      </span>

      {toast.onUndo && (
        <button
          onClick={handleUndo}
          className={`
            flex items-center gap-1 px-2 py-1 rounded text-xs font-medium
            hover:bg-black/5 dark:hover:bg-white/10 transition-colors
            ${pill ? 'text-[var(--paper)]' : config.textClass}
          `}
        >
          <ChromeIcon name="undo" size={14} />
          Undo
          {toast.countdown ? <Countdown seconds={secondsLeft} digits={digits} /> : null}
        </button>
      )}

      {toast.action && (
        <button
          onClick={() => {
            toast.action?.onClick();
            handleRemove();
          }}
          className={`
            px-2 py-1 rounded text-xs font-medium
            hover:bg-black/5 dark:hover:bg-white/10 transition-colors
            ${pill ? 'text-[var(--paper)]' : config.textClass}
          `}
        >
          {toast.action.label}
          {toast.countdown ? <Countdown seconds={secondsLeft} digits={digits} /> : null}
        </button>
      )}

      {toast.dismissible && (
        <button
          onClick={handleRemove}
          className={`
            touch-target p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors
            ${pill ? 'text-[var(--paper)]' : 'text-[var(--ink-2)]'}
          `}
          aria-label="Dismiss"
        >
          <XIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

// ============================================================================
// TOAST CONTAINER
// ============================================================================

/**
 * Toast container - renders all active toasts
 * Should be included once at the app root level
 * 
 * Positioning:
 * - Mobile: Bottom right (safe area for FAB)
 * - Desktop: Bottom center (prevents FAB overlap)
 */
const noSubscribe = () => () => {};

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);
  // The portal target: document.body in the browser, nothing on a server render (and while hydrating one), which
  // useSyncExternalStore gives without a second render after mount. The body never changes, so nothing subscribes.
  const container = useSyncExternalStore(noSubscribe, () => document.body, () => null);
  const isMobile = useIsMobile();

  if (!container || toasts.length === 0) return null;

  return createPortal(
    <div 
      // Newest first in the DOM and at the top of the stack, so Tab follows the order the stack reads in and reaches the newest Undo first; the stack rests on the bottom edge, older toasts below the newest.
      className={`fixed z-[150] flex flex-col gap-2 ${
        isMobile 
          ? 'max-w-sm bottom-[var(--toast-offset,1rem)] right-4' 
          : // Centred by auto margins between both edges, not by left-1/2 and a translate: a box at left 50% sizes to fit only the half of the window right of it, so a narrow window wrapped a short message to three lines.
            'inset-x-0 mx-auto w-fit max-w-[min(36rem,calc(100vw-2rem))] bottom-[var(--toast-offset,1rem)]'
      }`}
      style={{ 
        paddingBottom: 'env(safe-area-inset-bottom)',
        ...(isMobile && { paddingRight: 'env(safe-area-inset-right)' }),
      }}
    >
      {toasts.map((toast, index) => (
        <ToastItemComponent
          key={toast.id}
          toast={toast}
          folded={index < toasts.length - MAX_VISIBLE_TOASTS}
          onRemove={() => removeToast(toast.id)}
        />
      )).reverse()}
    </div>,
    container
  );
};
