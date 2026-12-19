/**
 * @file PaneSeparator.tsx
 * @description The draggable divider of a resizable column (the docked pane, the side panel, an app's own list column): a 12 px strip over the column's hairline that shows a grip on hover, on focus and while dragging. Dragging it (pointer events with capture, mouse, pen and touch) sets the column's width within `min` and `max`; with the focus on it the arrow keys move it 16 px (64 with Shift), Home and End go to the narrowest and the widest, and Enter or a double-click forgets the width (`onReset`, back to the column's default). It is a `role="separator"` with its value, so a screen reader says how wide the column is.
 * Which way is wider follows the edge it sits on, read from where it is drawn when a drag or a key starts: on the column's right edge, right widens; on its left edge (a side panel, a sheet that moved to the left), left does. The arrows always move the divider the way they point.
 * Place it inside the column (positioned) with `className` putting it on the edge (`left-full`, say): it centres itself on that line. A column that clips what overflows it (a sliding side panel) passes `inside`: the strip then lies within the column from its edge (`left-0` or `right-0`), with the line on the edge. The width is the app's to keep (per device is fine: a layout, not a preference).
 * Why not `ResizeHandle`: that one is a mouse-only div with no keyboard and no value. Generalised from Harbour's mail list divider.
 * Used by: AppFrame (`paneResize`), SidePanel (`resize`) and apps' own columns.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** How a column is resized: its label, its bounds and what to do with a new width. AppFrame's `paneResize` and SidePanel's `resize` take it. */
export interface PaneResize {
  /** The separator's accessible name, e.g. "Mail list width". */
  label: string;
  min: number;
  max: number;
  /** A new width, already within `min` and `max`. */
  onChange: (width: number) => void;
  /** Forget the width: back to the column's default. */
  onReset: () => void;
}

export interface PaneSeparatorProps extends PaneResize {
  /** The column's width now, in px. */
  value: number;
  /** Placement classes: which edge of the column it sits on. */
  className?: string;
  /** The strip lies inside the column from its edge instead of centred on it (a column that clips what overflows it). */
  inside?: boolean;
  testId?: string;
}

const STEP = 16;
const BIG_STEP = 64;

/** True when the separator sits on its column's left half: dragging left then widens the column. */
function onStartEdge(separator: HTMLElement): boolean {
  const column = separator.parentElement?.getBoundingClientRect();
  if (!column || column.width === 0) return false;
  const own = separator.getBoundingClientRect();
  return own.left + own.width / 2 < column.left + column.width / 2;
}

export function PaneSeparator({ label, value, min, max, onChange, onReset, className = '', inside = false, testId }: PaneSeparatorProps) {
  const start = useRef<{ x: number; width: number; sign: 1 | -1 } | null>(null);
  const [dragging, setDragging] = useState(false);
  const clamp = (width: number) => Math.round(Math.min(max, Math.max(min, width)));

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    start.current = { x: event.clientX, width: value, sign: onStartEdge(event.currentTarget) ? -1 : 1 };
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from) return;
    const next = clamp(from.width + from.sign * (event.clientX - from.x));
    if (next !== value) onChange(next);
  };
  const up = () => {
    start.current = null;
    setDragging(false);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onReset();
      return;
    }
    const step = event.shiftKey ? BIG_STEP : STEP;
    const sign = onStartEdge(event.currentTarget) ? -1 : 1;
    const next = event.key === 'ArrowLeft' ? value - sign * step : event.key === 'ArrowRight' ? value + sign * step : event.key === 'Home' ? min : event.key === 'End' ? max : null;
    if (next === null) return;
    event.preventDefault();
    onChange(clamp(next));
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={`${label}: drag, or double-click to reset`}
      data-pane-separator=""
      data-dragging={dragging ? '' : undefined}
      data-testid={testId}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onDoubleClick={onReset}
      onKeyDown={key}
      className={`group/sep absolute inset-y-0 z-30 flex w-3 cursor-col-resize touch-none items-center justify-center outline-none ${inside ? '' : '-translate-x-1/2'} ${className}`}
    >
      {/* The hairline darkens under the pointer, and a grip shows in the middle of it. */}
      <span aria-hidden="true" data-sep-line="" className={`absolute inset-y-0 w-px ${inside ? 'left-0' : 'left-1/2 -translate-x-1/2'} bg-transparent transition-colors group-hover/sep:bg-[var(--line-2)] group-focus-visible/sep:bg-[var(--line-2)] group-data-[dragging]/sep:bg-[var(--line-2)]`} />
      <span aria-hidden="true" className="relative h-9 w-[5px] rounded-full bg-[var(--paper)] opacity-0 shadow-[inset_0_0_0_1px_var(--line-2)] transition-opacity group-hover/sep:opacity-100 group-focus-visible/sep:opacity-100 group-focus-visible/sep:shadow-[inset_0_0_0_2px_var(--coral-line)] group-data-[dragging]/sep:bg-[var(--ink-2)] group-data-[dragging]/sep:opacity-100" />
    </div>
  );
}
