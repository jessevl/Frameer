/**
 * @file classes.ts
 * @description The non-component parts of the settings kit, apart from the components so fast refresh keeps working: the class names of a row's quiet pill button, of the coral Save button and of the red-ink danger button (all 44 px tall on a phone), of a text field inside an opened row, and `createUnsavedText`, which binds the app's navigation blocker so typed text not saved yet asks before the page is left.
 * Used by: the suite apps' Settings pages, rows.tsx and DangerZone.
 */
import { useEffect } from 'react';

/** The quiet pill button on a row's right side (Sign out, Revoke, Check now); 44 px tall on a phone. */
export const ROW_BUTTON =
  'inline-flex h-8 flex-none items-center justify-center rounded-full px-3 text-[12.5px] font-medium text-[var(--ink)] shadow-[0_0_0_1px_var(--line-2)] outline-none hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50 max-sm:h-11 max-sm:px-4';

/** The coral button that saves typed text or adds something; 44 px tall on a phone. */
export const SAVE_BUTTON =
  'inline-flex h-9 flex-none items-center justify-center rounded-full bg-[var(--coral-strong)] px-4 text-[13px] font-semibold text-[var(--color-button-primary-text)] outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50 max-sm:h-11';

/** The button that does the destructive thing, inside an opened danger row: red ink on a hairline, never a red fill. */
export const DANGER_BUTTON =
  'inline-flex h-9 flex-none items-center justify-center rounded-full px-4 text-[13px] font-semibold text-[var(--hue-red-ink)] shadow-[0_0_0_1px_var(--line-2)] outline-none hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50 max-sm:h-11';

/** A text field inside an opened row: 36 px with 14 px text, 44 px and 16 px on a phone (no zoom on iOS). */
export const FIELD =
  'h-9 w-full min-w-0 rounded-[10px] bg-[var(--paper)] px-3 text-[14px] text-[var(--ink)] shadow-[0_0_0_1px_var(--line-2)] outline-none placeholder:text-[var(--ink-3)] focus-visible:shadow-[0_0_0_2px_var(--focus-ring)] disabled:opacity-60 max-sm:h-11 max-sm:text-base';

/** What the kit needs of an app's navigation blocker (Drift's, Harbour's `useNavigationBlockerStore` state). */
export interface UnsavedTextBlocker {
  setDirty: (key: string, dirty: boolean) => void;
  clearDirty: (key: string) => void;
}

/** A hook that holds the blocker while `dirty` and lets go when it is not, or when the field goes; `key` names the field. */
export type UnsavedTextHook = (key: string, dirty: boolean) => void;

/** Binds the app's blocker (read at each change, so a store's current state is used) into the hook its pages call. */
export function createUnsavedText(blocker: () => UnsavedTextBlocker): UnsavedTextHook {
  return function useUnsavedText(key: string, dirty: boolean): void {
    useEffect(() => {
      const { setDirty, clearDirty } = blocker();
      setDirty(key, dirty);
      return () => clearDirty(key);
    }, [key, dirty]);
  };
}

/** The hook for a page without a blocker (and the kit's rows when none is passed). */
export const noUnsavedText: UnsavedTextHook = () => undefined;
