/**
 * @file ManagedParts.tsx
 * @description The parts an app shows when the suite's account manager runs its accounts (D-55): `ContinueWithYard` (the primary sign-in button and its "Signed in to Yard: one tap" hint), `OwnerSignInLink` (a quiet link that reveals the app's own e-mail and password form, for the owner), `ManagedByYard` (a coral-soft strip "People are managed in Yard." with an "Open in Yard" link) and `LockedRow` (a settings row whose value is changed elsewhere: lock icon and "Change in Yard"). All words are props with the suite's defaults; no app is named here.
 * Used by: the apps' sign-in page, Settings account and people screens.
 */
import React, { useId, useState } from 'react';
import { cn } from '@frameer/lib/design-system';
import Button from '../components/ui/Button';
import { LineIcon } from '../icons/LineIcon';
import { AuthHint } from './AuthParts';

export interface ContinueWithYardProps {
  onClick: () => void;
  /** The manager's name on the button; "Yard" by default. */
  provider?: string;
  /** The line under the button; pass `null` for none. */
  hint?: React.ReactNode;
  busy?: boolean;
  disabled?: boolean;
}

/** The primary button of a managed sign-in page with its one-tap hint. */
export const ContinueWithYard: React.FC<ContinueWithYardProps> = ({ onClick, provider = 'Yard', hint, busy = false, disabled = false }) => (
  <div className="flex flex-col gap-2.5">
    <Button type="button" variant="primary" size="md" className="w-full" onClick={onClick} disabled={busy || disabled}>
      {busy ? 'Opening…' : `Continue with ${provider}`}
    </Button>
    {hint === null ? null : <AuthHint small>{hint ?? `Signed in to ${provider}? One tap.`}</AuthHint>}
  </div>
);

export interface OwnerSignInLinkProps {
  /** The app's own e-mail and password form. */
  children: React.ReactNode;
  label?: string;
}

/** A small link ("Owner sign-in") that opens the app's own form beneath it; a second press folds it away again. */
export const OwnerSignInLink: React.FC<OwnerSignInLinkProps> = ({ children, label = 'Owner sign-in' }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="self-center text-xs font-medium text-[var(--ink-2)] hover:text-[var(--coral-ink)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--coral-line)] focus-visible:outline-none"
      >
        {label}
      </button>
      {open ? (
        <div id={id} data-testid="owner-sign-in">
          {children}
        </div>
      ) : null}
    </div>
  );
};

/** The "↗ Open in Yard" style link: opens in this tab (the manager is another page of the same suite). */
const OutLink: React.FC<{ href: string; children: React.ReactNode; className?: string }> = ({ href, children, className }) => (
  <a
    href={href}
    className={cn('inline-flex items-center gap-1 font-medium text-[var(--coral-ink)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--coral-line)] focus-visible:outline-none', className)}
  >
    {children}
    <span aria-hidden="true">↗</span>
  </a>
);

export interface ManagedByYardProps {
  /** What is managed there: "People". */
  things?: string;
  /** "are" for a plural thing (the default), "is" for a singular one. */
  verb?: 'is' | 'are';
  href: string;
  provider?: string;
  /** Replaces the link's words ("Open in Yard"). */
  linkLabel?: string;
  className?: string;
}

/** A coral-soft strip: "<things> are managed in Yard." and the link there. */
export const ManagedByYard: React.FC<ManagedByYardProps> = ({ things = 'People', verb = 'are', href, provider = 'Yard', linkLabel, className }) => (
  <div
    role="note"
    data-testid="managed-strip"
    className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[var(--radius-tree)] bg-[var(--coral-soft)] px-3.5 py-2.5 text-sm text-[var(--ink)]', className)}
  >
    <span>
      {things} {verb} managed in {provider}.
    </span>
    <OutLink href={href}>{linkLabel ?? `Open in ${provider}`}</OutLink>
  </div>
);

export interface LockedRowProps {
  label: string;
  /** The current value, shown as text. */
  value: React.ReactNode;
  href: string;
  provider?: string;
  className?: string;
}

/** A read-only settings row: label, value, a lock and "Change in Yard ↗". */
export const LockedRow: React.FC<LockedRowProps> = ({ label, value, href, provider = 'Yard', className }) => (
  <div data-testid="locked-row" className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5', className)}>
    <div className="min-w-0">
      <p className="text-[12.5px] text-[var(--ink-2)]">{label}</p>
      <p className="flex items-center gap-1.5 truncate text-sm text-[var(--ink)]">
        <LineIcon name="lock" size={14} className="text-[var(--ink-3)]" />
        <span className="truncate">{value}</span>
      </p>
    </div>
    <OutLink href={href} className="text-sm">
      Change in {provider}
    </OutLink>
  </div>
);
