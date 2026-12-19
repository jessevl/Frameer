/**
 * @file RailAccount.test.tsx
 * @description The rail account button: avatar face, tile with badge, the menu's rows, managed rows, Escape and outside press, the phone sheet.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RailAccount, type RailAccountProps } from './RailAccount';

const base: RailAccountProps = {
  person: { name: 'Sanne Vos', email: 'sanne@example.com', hue: 'coral' as never },
  theme: 'system',
  onTheme: () => {},
  onSignOut: () => {},
  sheet: false,
};

describe('RailAccount', () => {
  it('shows the avatar initials as the button face', () => {
    render(<RailAccount {...base} />);
    const button = screen.getByRole('button', { name: 'Account (Sanne Vos)' });
    expect(button.querySelector('[data-avatar]')?.textContent).toBe('SV');
    // Named by its words, never an aria-label the visible initials are not part of (axe label-content-name-mismatch).
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the initials the person chose', () => {
    render(<RailAccount {...base} person={{ ...base.person, initials: 'S' }} />);
    expect(screen.getByRole('button', { name: 'Account (Sanne Vos)' }).querySelector('[data-avatar]')?.textContent).toBe('S');
  });

  it('shows the tile with a person badge when given a tile', () => {
    render(<RailAccount {...base} tile={<i data-testid="tile" />} />);
    expect(screen.getByTestId('tile')).toBeTruthy();
    expect(screen.getByTestId('account-badge').textContent).toBe('SV');
  });

  it('opens a menu with who, theme, account and sign out, and runs the callbacks', () => {
    const onSignOut = vi.fn();
    const onYourAccount = vi.fn();
    const onTheme = vi.fn();
    render(<RailAccount {...base} onSignOut={onSignOut} onYourAccount={onYourAccount} onTheme={onTheme} section={<p>Workspaces</p>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Account (Sanne Vos)' }));
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    expect(screen.getByText('sanne@example.com')).toBeTruthy();
    expect(screen.getByText('Workspaces')).toBeTruthy();
    expect(screen.queryByText(/Signed in with/)).toBeNull();
    expect(screen.queryByText(/Yard account/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(onTheme).toHaveBeenCalledWith('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Your account' }));
    expect(onYourAccount).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Account (Sanne Vos)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('shows the Yard rows when managed', () => {
    render(<RailAccount {...base} managed yardAccountHref="https://box.local/account" />);
    fireEvent.click(screen.getByRole('button', { name: 'Account (Sanne Vos)' }));
    expect(screen.getByText('Signed in with Yard')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Yard account/ }).getAttribute('href')).toBe('https://box.local/account');
  });

  it('closes on Escape and returns focus, and on a press outside', () => {
    render(<RailAccount {...base} />);
    const button = screen.getByRole('button', { name: 'Account (Sanne Vos)' });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws the same menu in a sheet on a phone', () => {
    render(<RailAccount {...base} sheet />);
    fireEvent.click(screen.getByRole('button', { name: 'Account (Sanne Vos)' }));
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });
});
