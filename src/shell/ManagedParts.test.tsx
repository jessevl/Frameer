/**
 * @file ManagedParts.test.tsx
 * @description The managed-account parts: the sign-in button and its hint, the owner link that reveals a form, the strip and the locked row.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContinueWithYard, LockedRow, ManagedByYard, OwnerSignInLink } from './ManagedParts';

describe('ContinueWithYard', () => {
  it('calls back on press and shows the default hint', () => {
    const onClick = vi.fn();
    render(<ContinueWithYard onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Yard' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByText(/One tap/)).toBeTruthy();
  });
  it('takes a custom hint, none, and disables while busy', () => {
    const { rerender } = render(<ContinueWithYard onClick={() => {}} hint="Signed in to Yard: one tap" />);
    expect(screen.getByText('Signed in to Yard: one tap')).toBeTruthy();
    rerender(<ContinueWithYard onClick={() => {}} hint={null} busy />);
    expect(screen.queryByText(/tap/i)).toBeNull();
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('OwnerSignInLink', () => {
  it('reveals and hides its children', () => {
    render(
      <OwnerSignInLink>
        <form aria-label="own form" />
      </OwnerSignInLink>,
    );
    expect(screen.queryByLabelText('own form')).toBeNull();
    const link = screen.getByRole('button', { name: 'Owner sign-in' });
    expect(link.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(link);
    expect(screen.getByLabelText('own form')).toBeTruthy();
    expect(link.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(link);
    expect(screen.queryByLabelText('own form')).toBeNull();
  });
});

describe('ManagedByYard', () => {
  it('says what is managed and links there', () => {
    render(<ManagedByYard href="https://box.local/people" />);
    expect(screen.getByText('People are managed in Yard.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open in Yard/ }).getAttribute('href')).toBe('https://box.local/people');
  });
  it('uses "is" for a singular thing', () => {
    render(<ManagedByYard things="Your account" verb="is" href="/x" />);
    expect(screen.getByText('Your account is managed in Yard.')).toBeTruthy();
  });
});

describe('LockedRow', () => {
  it('shows the value, a lock and the change link', () => {
    const { container } = render(<LockedRow label="Email" value="a@b.c" href="https://box.local/account" />);
    expect(screen.getByText('a@b.c')).toBeTruthy();
    expect(container.querySelector('[data-line="lock"]')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Change in Yard/ }).getAttribute('href')).toBe('https://box.local/account');
  });
});
