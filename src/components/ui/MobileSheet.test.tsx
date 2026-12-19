/**
 * @file MobileSheet.test.tsx
 * @description MobileSheet's Close: a labelled button that closes the sheet, 32 px with a pointer and a 44 px target on touch (`pointer: coarse`), the drawn icon unchanged.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import MobileSheet from './MobileSheet';

describe('MobileSheet', () => {
  it('has a Close that is a 44 px target on touch and closes the sheet', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(
      <MobileSheet isOpen onClose={onClose} title="Task">
        <p>Body</p>
      </MobileSheet>,
    );
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close.className).toContain('pointer-coarse:h-11');
    expect(close.className).toContain('pointer-coarse:w-11');
    fireEvent.click(close);
    act(() => void vi.runAllTimers());
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
