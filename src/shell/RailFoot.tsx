/**
 * @file RailFoot.tsx
 * @description The foot of the rail in one order for every suite app, top to bottom: the app switcher (AppSwitcher, drawn only when Yard told the app about other installed apps), Settings, then the account last. Sync no longer lives here: it is the dot after the title (SyncDot, owner 2026-12-01). Each app fills the slots it has (Yard puts Terminal beside Settings), so the foot reads the same in every suite app. Pass it as the Rail's `footer`.
 * Used by: the suite apps' rails.
 */
import type { ReactNode } from 'react';

export interface RailFootProps {
  /** The app switcher (`<AppSwitcher current apps />`). */
  apps?: ReactNode;
  /** The Settings link, and anything that belongs beside it (Yard's Terminal). */
  settings?: ReactNode;
  /** The signed-in account, always last. */
  account?: ReactNode;
}

export function RailFoot({ apps, settings, account }: RailFootProps) {
  return (
    <>
      {apps}
      {settings}
      {account}
    </>
  );
}
