/**
 * @file useLatestRef.ts
 * @description A ref that holds the latest committed value of a prop or callback, for effects and handlers that read it
 * without re-running when it changes (a draw function, an onClose, a menu's items).
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Returns a ref whose `current` is the value from the last committed render. It is written in a layout effect rather
 * than during render, so a render React throws away (StrictMode's second pass, an interrupted render) never leaks
 * into it, and it is already current when the component's own effects and any event handler run.
 */
export function useLatestRef<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
