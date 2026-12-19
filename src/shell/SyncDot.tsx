/**
 * @file SyncDot.tsx
 * @description The suite's one sync indicator: a small dot right after the title that line shows: on a desktop after the pane's heading while the pane docks (PaneHeading `status`), otherwise after the breadcrumb (DockedBar `status`); on a phone after the bar's title (PhoneHeader `status`). Quiet when everything is saved, so it reads as part of the title: faint while synced, breathing while a sync runs, amber while changes wait to go up, an empty ring offline, coral on a problem. Colour never carries the state alone: `label` (the app's words, "Saved", "Outlook needs you to sign in again") is the tooltip and the accessible name, and a change of its words is read out once in a polite live region (a change of state with the same words reads nothing).
 * It is a button with `onClick` (Lighthouse refreshes), a link with `href` (Harbour's problem opens the page that fixes it), and otherwise a plain mark with its label. The target is 28 px on a desktop and 44 px tall on a phone.
 * Needs the styles in `@frameer/ui/styles/shell.css` (`.fr-sync`).
 * Used by: the apps' DockedBar `status` and PhoneHeader `status`.
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { AppLink } from './AppLink';

export type SyncState = 'synced' | 'syncing' | 'waiting' | 'offline' | 'error';

export interface SyncDotProps {
  state: SyncState;
  /** The state in the app's words: the tooltip, the accessible name and what the live region reads. */
  label: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  href?: string;
  testId?: string;
}

/** Reads the label out when it changes, never on the first render. A change of state alone (an app may hold its words back while the dot moves, as Drift does for a change that goes out within a second) reads nothing. */
function useAnnouncement(label: string): string {
  const [said, setSaid] = useState('');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaid(label);
  }, [label]);
  return said;
}

export function SyncDot({ state, label, onClick, href, testId = 'sync-dot' }: SyncDotProps) {
  const said = useAnnouncement(label);
  const dot = <i aria-hidden="true" />;
  const common = { className: 'fr-sync', 'data-state': state, 'data-testid': testId, title: label } as const;
  const control =
    href !== undefined ? (
      <AppLink {...common} href={href} aria-label={label} onClick={onClick}>
        {dot}
      </AppLink>
    ) : onClick ? (
      <button {...common} type="button" aria-label={label} onClick={onClick}>
        {dot}
      </button>
    ) : (
      <span {...common} role="img" aria-label={label}>
        {dot}
      </span>
    );
  return (
    <>
      {control}
      <span className="sr-only" role="status" aria-live="polite">
        {said}
      </span>
    </>
  );
}
