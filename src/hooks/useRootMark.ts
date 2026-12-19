/**
 * @file useRootMark.ts
 * @description Puts an attribute on `<html>` while at least one mounted component asks for it, so a stylesheet can answer to a part being on screen with `:root[data-…]` instead of `:root:has(…)`. A `:has()` on the root makes the browser re-check the whole document on every insertion and restyle every element when it flips (custom properties inherit); an attribute changes only when the part comes or goes. Several holders of one mark are counted, so the mark stays until the last one lets go.
 * Used by: SelectionPill (`data-lifts-toasts`), PhoneTabBar (`data-phone-tabs`).
 */
import { useLayoutEffect } from 'react';

const holders = new Map<string, number>();

function hold(name: string, delta: 1 | -1): void {
  const count = Math.max(0, (holders.get(name) ?? 0) + delta);
  if (count === 0) holders.delete(name);
  else holders.set(name, count);
  const root = document.documentElement;
  if (count > 0 && !root.hasAttribute(name)) root.setAttribute(name, '');
  else if (count === 0) root.removeAttribute(name);
}

/** Holds the `name` attribute on `<html>` while `on` is true. A layout effect, so the mark is in place in the frame the part first paints. */
export function useRootMark(name: `data-${string}`, on: boolean): void {
  useLayoutEffect(() => {
    if (!on) return;
    hold(name, 1);
    return () => hold(name, -1);
  }, [name, on]);
}
