/**
 * @file SyncDot.test.tsx
 * @description SyncDot carries its state as data and its words as name and tooltip, is a button, a link or a plain mark, reads a change of its words out once (not the first state, nor a change of state alone), and passes axe.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { axeViolations } from '../test/axe';
import { renderInRouter } from '../test/router';
import { SyncDot } from './SyncDot';

describe('SyncDot', () => {
  it('is a plain mark with its words when it does nothing', () => {
    render(<SyncDot state="synced" label="Saved" />);
    const dot = screen.getByRole('img', { name: 'Saved' });
    expect(dot).toHaveAttribute('data-state', 'synced');
    expect(dot).toHaveAttribute('title', 'Saved');
  });

  it('is a button with onClick and a link with href', async () => {
    const onClick = vi.fn();
    render(<SyncDot state="synced" label="Up to date, refresh" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Up to date, refresh' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    await renderInRouter(<SyncDot state="error" label="Outlook needs you to sign in again" href="/settings/connectors" />);
    expect(screen.getByRole('link', { name: 'Outlook needs you to sign in again' })).toHaveAttribute('href', '/settings/connectors');
  });

  it('reads a change of state out once, never the first state', () => {
    const { rerender } = render(<SyncDot state="synced" label="Saved" />);
    expect(screen.getByRole('status')).toHaveTextContent('');
    rerender(<SyncDot state="offline" label="Offline, changes are kept" />);
    expect(screen.getByRole('status')).toHaveTextContent('Offline, changes are kept');
  });

  it('reads nothing out when only the state changes and the words stay', () => {
    const { rerender } = render(<SyncDot state="synced" label="Synced" />);
    rerender(<SyncDot state="waiting" label="Synced" />);
    rerender(<SyncDot state="synced" label="Synced" />);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('passes axe', async () => {
    render(<SyncDot state="syncing" label="Syncing" onClick={vi.fn()} />);
    expect(await axeViolations()).toEqual([]);
  });
});
