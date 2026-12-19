/**
 * @file Toast.test.tsx
 * @description The toast: at most three show at once, a plain older one is dropped and one with a live Undo is folded and shows again; it goes after its duration, pauses while the pointer or the focus is on it, shows the seconds left beside an action, runs the action once, wears the pill variant, and has no axe violations.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { axeViolations } from '../../test/axe';
import { ToastContainer, MAX_VISIBLE_TOASTS, toastInfo, toastWithAction, useToastStore } from './Toast';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => useToastStore.getState().clearAll());
  vi.useRealTimers();
});

describe('Toast', () => {
  it('goes after its duration', () => {
    render(<ToastContainer />);
    act(() => { toastInfo('Saved'); });
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(4200); });
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('pauses on hover and on focus, and keeps the time left', () => {
    render(<ToastContainer />);
    act(() => { toastWithAction('Moved', { label: 'Undo', onClick: vi.fn() }, { duration: 4000 }); });
    const toast = screen.getByTestId('toast');
    act(() => { vi.advanceTimersByTime(3000); });
    fireEvent.pointerEnter(toast);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByText('Moved')).toBeInTheDocument();
    fireEvent.pointerLeave(toast);
    act(() => { vi.advanceTimersByTime(900); });
    expect(screen.getByText('Moved')).toBeInTheDocument();
    fireEvent.focus(toast);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByText('Moved')).toBeInTheDocument();
    fireEvent.blur(toast);
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByText('Moved')).toBeNull();
  });

  it('shows the seconds left beside the action and runs it once', async () => {
    const onClick = vi.fn();
    render(<ToastContainer />);
    act(() => { toastWithAction('Moved', { label: 'Undo', onClick }); });
    const button = screen.getByRole('button', { name: /Undo/ });
    expect(button).toHaveTextContent('8');
    act(() => { vi.advanceTimersByTime(3100); });
    expect(button).toHaveTextContent('5');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('wears the pill variant and passes axe', async () => {
    vi.useRealTimers();
    const { container } = render(<ToastContainer />);
    act(() => { toastWithAction('Moved', { label: 'Undo', onClick: vi.fn() }); });
    expect(screen.getByTestId('toast')).toHaveAttribute('data-variant', 'pill');
    expect(await axeViolations(document.body)).toEqual([]);
    expect(container).toBeDefined();
  });

  it('shows at most three toasts, drops older plain ones and folds one whose Undo is live', () => {
    render(<ToastContainer />);
    const undo = vi.fn();
    act(() => {
      toastWithAction('Moved', { label: 'Undo', onClick: undo }, { duration: 5000 });
      toastInfo('One');
      toastInfo('Two');
      toastInfo('Three');
    });
    const shown = () => screen.queryAllByTestId('toast').filter((el) => el.style.display !== 'none').map((el) => el.textContent);
    expect(MAX_VISIBLE_TOASTS).toBe(3);
    expect(shown()).toHaveLength(3);
    expect(screen.queryByText('Moved')).toBeInTheDocument();
    expect(screen.getByText('Moved').closest('[data-testid="toast"]')).toHaveStyle({ display: 'none' });
    act(() => { toastInfo('Four'); });
    expect(shown()).toHaveLength(3);
    expect(screen.queryByText('One')).toBeNull();
    // Time passes while it is folded: its Undo is still there once a slot frees.
    act(() => { vi.advanceTimersByTime(4300); });
    expect(shown()).toEqual(['Moved' + 'Undo5']);
  });

  it('puts the newest toast first in the DOM and at the top of the stack, so Tab follows the screen and reaches its Undo first', () => {
    render(<ToastContainer />);
    act(() => {
      toastWithAction('Dragged', { label: 'Undo', onClick: vi.fn() }, { duration: 5000 });
      toastWithAction('Resized', { label: 'Undo', onClick: vi.fn() }, { duration: 5000 });
      toastWithAction('Moved all', { label: 'Undo', onClick: vi.fn() }, { duration: 5000 });
    });
    const order = screen.getAllByTestId('toast').map((el) => el.textContent?.replace(/Undo.*$/, ''));
    expect(order).toEqual(['Moved all', 'Resized', 'Dragged']);
    expect(screen.getAllByRole('button', { name: /Undo/ })[0]?.closest('[data-testid="toast"]')).toHaveTextContent('Moved all');
    // The column is drawn top-down (not reversed), so the DOM order is the order on screen: the newest on top.
    const stack = screen.getAllByTestId('toast')[0]?.parentElement;
    expect(stack).toHaveClass('flex-col');
    expect(stack).not.toHaveClass('flex-col-reverse');
    // Centred between both edges (auto margins), so the stack may use the whole window's width, not the half right of its middle.
    expect(stack).toHaveClass('inset-x-0', 'mx-auto', 'w-fit');
    expect(stack).not.toHaveClass('left-1/2');
  });

  it('gives both variants one height for one line, and keeps the countdown as wide as its first value', () => {
    render(<ToastContainer />);
    act(() => {
      toastInfo('Plain');
      toastWithAction('Pill', { label: 'Undo', onClick: vi.fn() }, { duration: 12000 });
    });
    for (const toast of screen.getAllByTestId('toast')) expect(toast).toHaveClass('min-h-12');
    // The message's own width sizes the toast (a zero flex basis made a short message wrap in a narrow toast).
    for (const message of screen.getAllByTestId('toast-message')) expect(message).toHaveClass('flex-auto');
    const seconds = screen.getByText('12');
    expect(seconds.style.minWidth).toBe('2ch');
  });

  it('shows a folded Undo again when a slot frees, with its time kept', () => {
    render(<ToastContainer />);
    act(() => {
      toastWithAction('Moved', { label: 'Undo', onClick: vi.fn() }, { duration: 6000 });
      toastInfo('A');
      toastInfo('B');
      toastInfo('C');
    });
    act(() => { vi.advanceTimersByTime(4200); });
    // A, B, C have gone; Moved is the only one left and shows.
    expect(screen.getByText('Moved').closest('[data-testid="toast"]')).not.toHaveStyle({ display: 'none' });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText('Moved')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1300); });
    expect(screen.queryByText('Moved')).toBeNull();
  });
});
