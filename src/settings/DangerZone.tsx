/**
 * @file DangerZone.tsx
 * @description The last group of a page, for what cannot be undone (delete an account, delete a workspace, turn off and delete data): a group under "Danger zone" whose rows have their name in the red ink and open in place to say what is lost and to ask for the confirmation (a typed name, the password) before the red-ink button acts. Never a red fill, never a coloured edge.
 * Used by: the suite apps' Settings pages.
 */
import type { FormEvent, ReactNode } from 'react';
import type { LineName } from '@frameer/icons/LineIcon';
import { DANGER_BUTTON } from './classes';
import { Group, Row } from './kit';

/** The group, last on its page. */
export function DangerZone({ title = 'Danger zone', foot, children, testId }: { title?: string; foot?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <Group title={title} foot={foot} testId={testId}>
      {children}
    </Group>
  );
}

/** One destructive action: the row names it in the red ink and opens to `DangerConfirm` (or anything else). */
export function DangerRow({ line, label, hint, children, open, onOpenChange, name, testId }: { line?: LineName; label: string; hint?: ReactNode; children: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; name?: string; testId?: string }) {
  return (
    <Row line={line} label={label} hint={hint} danger open={open} onOpenChange={onOpenChange} name={name} testId={testId}>
      {children}
    </Row>
  );
}

export interface DangerConfirmProps {
  /** What is lost, in one or two sentences: the only explanatory words a settings page keeps. */
  consequence: ReactNode;
  /** The fields that confirm it (the password, the name typed again). */
  children?: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  busyLabel?: string;
  /** The confirmation is not complete yet (the typed name does not match). */
  disabled?: boolean;
  onConfirm: () => void;
  /** Lines under the button (what blocks it: the workspaces to hand over first). */
  after?: ReactNode;
  testId?: string;
}

/** The inside of an opened danger row: the consequence, the confirming fields and the red-ink button; Enter in a field confirms too. */
export function DangerConfirm({ consequence, children, confirmLabel, busy = false, busyLabel, disabled = false, onConfirm, after, testId }: DangerConfirmProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && !disabled) onConfirm();
  };
  return (
    <form className="space-y-3" onSubmit={submit} data-testid={testId}>
      <p className="text-[13px] text-[var(--ink-2)]">{consequence}</p>
      {children}
      <div className="flex justify-end">
        <button type="submit" disabled={busy || disabled} className={DANGER_BUTTON}>
          {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
        </button>
      </div>
      {after}
    </form>
  );
}
