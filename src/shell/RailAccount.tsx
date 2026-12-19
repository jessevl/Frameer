/**
 * @file RailAccount.tsx
 * @description The one account button for every suite app's RailFoot `account` slot. Its face is the person's avatar (picture, or initial on their hue), or the app's own `tile` (Drift's workspace tile) with the person's small avatar as a badge in the corner. It opens a menu: on a desktop a popover beside the rail, on a phone (`sheet`) a bottom sheet, so an app's More menu can open the same content. The menu holds the header (name, e-mail, "Signed in with Yard" when `managed`), the app's optional `section` (Drift: workspaces and New workspace), the theme choice, "Your account", "Yard account ↗" when managed, and Sign out. Escape closes and returns focus to the button, a press outside closes, and the first control takes focus on open.
 * `RailAccountMenu` is the menu content alone, for a phone sheet the app opens from its own More button.
 * Used by: the apps' rails (RailFoot `account`) and phone More menus.
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../components/ui/Avatar';
import MobileSheet from '../components/ui/MobileSheet';
import Popover from '../components/ui/Popover';
import { ThemeChoice } from '../components/ui/ThemeChoice';
import type { ThemeMode } from '../components/ui/ThemeInitializer';
import { LineIcon } from '../icons/LineIcon';
import type { HueName } from '@frameer/lib/hues';
import { useIsMobile } from './useShellMode';

export interface RailAccountPerson {
  name: string;
  email?: string;
  hue?: HueName;
  /** The initials the person chose (Harbour lets people pick one); the name's first letter otherwise. */
  initials?: string;
  /** A picture of the person. */
  picture?: string;
}

export interface RailAccountProps {
  person: RailAccountPerson;
  /** The app's own face for the button (a workspace tile); the person's avatar becomes a corner badge. */
  tile?: React.ReactNode;
  /** The app's block in the menu, above the theme (workspaces list, New workspace). It gets `close` to dismiss the menu after a choice. */
  section?: React.ReactNode | ((close: () => void) => React.ReactNode);
  theme: ThemeMode;
  onTheme: (theme: ThemeMode) => void;
  onYourAccount?: () => void;
  onSignOut: () => void;
  /** Accounts are run by Yard: shows "Signed in with Yard" and the Yard account link. */
  managed?: boolean;
  /** Where "Yard account ↗" goes (required to show it). */
  yardAccountHref?: string;
  provider?: string;
  /** Force the sheet (true) or popover (false); follows the window width by default. */
  sheet?: boolean;
}

const ROW =
  'flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-tree)] px-2.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:outline-none';

export interface RailAccountMenuProps extends Omit<RailAccountProps, 'tile' | 'sheet'> {
  close: () => void;
}

export const RailAccountMenu: React.FC<RailAccountMenuProps> = ({ person, section, theme, onTheme, onYourAccount, onSignOut, managed, yardAccountHref, provider = 'Yard', close }) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-center gap-3 px-2 pt-1.5">
      <Avatar name={person.name} initials={person.initials} hue={person.hue} src={person.picture} size="lg" />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[var(--ink)]">{person.name}</p>
        {person.email ? <p className="truncate text-[12.5px] text-[var(--ink-2)]">{person.email}</p> : null}
        {managed ? <p className="text-[12.5px] text-[var(--ink-2)]">Signed in with {provider}</p> : null}
      </div>
    </div>
    {section ? <div className="border-t border-[var(--line)] pt-1">{typeof section === 'function' ? section(close) : section}</div> : null}
    <div className="px-1.5">
      <ThemeChoice value={theme} onChange={onTheme} />
    </div>
    <div className="flex flex-col border-t border-[var(--line)] pt-1">
      {onYourAccount ? (
        <button
          type="button"
          className={ROW}
          onClick={() => {
            close();
            onYourAccount();
          }}
        >
          <LineIcon name="user" size={16} />
          Your account
        </button>
      ) : null}
      {managed && yardAccountHref ? (
        <a href={yardAccountHref} className={ROW}>
          <LineIcon name="share" size={16} />
          {provider} account <span aria-hidden="true">↗</span>
        </a>
      ) : null}
      <button
        type="button"
        className={ROW}
        onClick={() => {
          close();
          onSignOut();
        }}
      >
        <LineIcon name="logout" size={16} />
        Sign out
      </button>
    </div>
  </div>
);

export const RailAccount: React.FC<RailAccountProps> = ({ sheet, tile, ...menu }) => {
  const { person } = menu;
  const mobile = useIsMobile();
  const asSheet = sheet ?? mobile;
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ left: 0, bottom: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open || asSheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !panel.current?.contains(target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    panel.current?.querySelector<HTMLElement>('button, a')?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, asSheet]);

  const toggle = () => {
    const rect = button.current?.getBoundingClientRect();
    if (rect) setPlace({ left: rect.right + 14, bottom: Math.max(10, window.innerHeight - rect.bottom) });
    setOpen((v) => !v);
  };
  const closeAndFocus = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={`icon-hv relative flex ${asSheet ? 'h-11 w-11' : 'h-10 w-10'} flex-shrink-0 items-center justify-center rounded-full hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:outline-none`}
      >
        {/* The name is the button's words, not an aria-label: the visible initials are not part of "Account (Sanne Vos)", which axe's label-content-name-mismatch (WCAG 2.5.3) refuses; the avatar is aria-hidden. */}
        <span className="sr-only">{`Account (${person.name})`}</span>
        {tile ? (
          <>
            {tile}
            <span className="absolute -right-0.5 -bottom-0.5" data-testid="account-badge">
              <Avatar name={person.name} initials={person.initials} hue={person.hue} src={person.picture} size="sm" ringed />
            </span>
          </>
        ) : (
          <Avatar name={person.name} initials={person.initials} hue={person.hue} src={person.picture} size="lg" className="h-[34px] w-[34px] text-sm" />
        )}
      </button>
      {open && !asSheet
        ? createPortal(
            <Popover ref={panel} width="xl" padding="sm" style={{ position: 'fixed', left: place.left, bottom: place.bottom }} className="motion-pop shadow-[var(--shadow-float)]">
              <div id={menuId} role="dialog" aria-label="Account">
                <RailAccountMenu {...menu} close={closeAndFocus} />
              </div>
            </Popover>,
            document.body,
          )
        : null}
      {asSheet ? (
        <MobileSheet isOpen={open} onClose={close} title="Account">
          <div id={menuId} className="px-2 pb-3">
            <RailAccountMenu {...menu} close={close} />
          </div>
        </MobileSheet>
      ) : null}
    </>
  );
};
