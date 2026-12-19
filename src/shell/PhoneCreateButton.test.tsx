/**
 * @file PhoneCreateButton.test.tsx
 * @description PhoneCreateButton and the stage's create action: the button presses, turns its plus while open and swallows the click after a long press; `useStageCreate` names the page's action while it is mounted and only clears its own; `StageCreateButton` follows it and keeps an empty slot of the same size when there is none.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { axeViolations } from '../test/axe';
import { PhoneCreateButton, StageCreateButton, useStageCreate } from './PhoneCreateButton';
import { useStageStore, type StageCreate } from './stageStore';

afterEach(() => useStageStore.getState().setCreate(null));

function Page({ action }: { action: StageCreate | null }) {
  useStageCreate(action);
  return null;
}

describe('PhoneCreateButton', () => {
  it('is a named button that presses, and says when what it opened is open', async () => {
    const onPress = vi.fn();
    const { container } = render(<PhoneCreateButton label="New event" onPress={onPress} open opensDialog />);
    const button = screen.getByRole('button', { name: 'New event' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('leaves out aria-expanded when it does not open a sheet', () => {
    render(<PhoneCreateButton label="Write a mail" onPress={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Write a mail' }).hasAttribute('aria-expanded')).toBe(false);
  });
});

describe('the stage create action', () => {
  it('draws the page\'s action and an empty slot without one', () => {
    const run = vi.fn();
    const { rerender } = render(
      <>
        <Page action={{ label: 'New contact', run }} />
        <StageCreateButton />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'New contact' }));
    expect(run).toHaveBeenCalledTimes(1);
    rerender(
      <>
        <Page action={null} />
        <StageCreateButton />
      </>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('create-fab-empty').getAttribute('aria-hidden')).toBe('true');
  });

  it('does not clear an action a newer page named', () => {
    const first = render(<Page action={{ label: 'Write a mail', run: vi.fn() }} />);
    render(<Page action={{ label: 'New event', run: vi.fn() }} />);
    act(() => first.unmount());
    expect(useStageStore.getState().create?.label).toBe('New event');
  });
});
