/**
 * @file PaneSeparator.test.tsx
 * @description PaneSeparator: a labelled vertical separator with its value; a drag on a column's right edge widens it to the right and on its left edge to the left, within the bounds; the arrows move it 16 px (64 with Shift) the way they point, Home and End go to the ends; Enter and a double-click reset; `inside` keeps the strip within the column; and axe.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { axeViolations } from '../test/axe';
import { PaneSeparator } from './PaneSeparator';

function rect(left: number, width: number): DOMRect {
  return { left, right: left + width, width, top: 0, bottom: 100, height: 100, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
}

/** Draws the separator on a 300 px column at x 100, on its right edge (`end`) or its left edge. */
function setup(edge: 'end' | 'start' = 'end', value = 300) {
  const onChange = vi.fn();
  const onReset = vi.fn();
  render(
    <div data-testid="column">
      <PaneSeparator label="List width" value={value} min={200} max={500} onChange={onChange} onReset={onReset} />
    </div>,
  );
  const separator = screen.getByRole('separator', { name: 'List width' });
  vi.spyOn(screen.getByTestId('column'), 'getBoundingClientRect').mockReturnValue(rect(100, 300));
  vi.spyOn(separator, 'getBoundingClientRect').mockReturnValue(edge === 'end' ? rect(394, 12) : rect(94, 12));
  return { separator, onChange, onReset };
}

describe('PaneSeparator', () => {
  it('is a labelled vertical separator that says the width', async () => {
    const { separator } = setup();
    expect(separator).toHaveAttribute('aria-orientation', 'vertical');
    expect(separator).toHaveAttribute('aria-valuenow', '300');
    expect(separator).toHaveAttribute('aria-valuemin', '200');
    expect(separator).toHaveAttribute('aria-valuemax', '500');
    expect(separator).toHaveAttribute('tabindex', '0');
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it('on a right edge, a drag to the right widens the column, within its bounds', () => {
    const { separator, onChange } = setup('end');
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 400, button: 0, pointerType: 'mouse' });
    expect(separator).toHaveAttribute('data-dragging');
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 440 });
    expect(onChange).toHaveBeenLastCalledWith(340);
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 900 });
    expect(onChange).toHaveBeenLastCalledWith(500);
    fireEvent.pointerUp(separator, { pointerId: 1 });
    expect(separator).not.toHaveAttribute('data-dragging');
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 300 });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('on a left edge (a side panel), a drag to the left widens it', () => {
    const { separator, onChange } = setup('start');
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 100, button: 0, pointerType: 'touch' });
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 60 });
    expect(onChange).toHaveBeenLastCalledWith(340);
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 300 });
    expect(onChange).toHaveBeenLastCalledWith(200);
  });

  it('ignores a right-button press', () => {
    const { separator, onChange } = setup();
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 400, button: 2, pointerType: 'mouse' });
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 440 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves with the arrows the way they point, and goes to the ends with Home and End', () => {
    const right = setup('end');
    fireEvent.keyDown(right.separator, { key: 'ArrowRight' });
    expect(right.onChange).toHaveBeenLastCalledWith(316);
    fireEvent.keyDown(right.separator, { key: 'ArrowLeft', shiftKey: true });
    expect(right.onChange).toHaveBeenLastCalledWith(236);
    fireEvent.keyDown(right.separator, { key: 'Home' });
    expect(right.onChange).toHaveBeenLastCalledWith(200);
    fireEvent.keyDown(right.separator, { key: 'End' });
    expect(right.onChange).toHaveBeenLastCalledWith(500);
    fireEvent.keyDown(right.separator, { key: 'a' });
    expect(right.onChange).toHaveBeenCalledTimes(4);
  });

  it('on a left edge, the left arrow widens', () => {
    const { separator, onChange } = setup('start');
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith(316);
  });

  it('resets with Enter and with a double-click', () => {
    const { separator, onReset } = setup();
    fireEvent.keyDown(separator, { key: 'Enter' });
    fireEvent.doubleClick(separator);
    expect(onReset).toHaveBeenCalledTimes(2);
  });

  it('centres on the edge, or lies inside the column with `inside`', () => {
    const { rerender } = render(<PaneSeparator label="A" value={300} min={200} max={500} onChange={vi.fn()} onReset={vi.fn()} />);
    expect(screen.getByRole('separator').className).toContain('-translate-x-1/2');
    rerender(<PaneSeparator label="A" value={300} min={200} max={500} onChange={vi.fn()} onReset={vi.fn()} inside />);
    expect(screen.getByRole('separator').className).not.toContain('-translate-x-1/2');
  });
});
