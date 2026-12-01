/**
 * @file AppSwitcher.tsx
 * @description The suite's app switcher (owner, 2026-12-01), at the top of the rail's foot (RailFoot `apps`), where the sync picture used to be. A 40 px rail button with nine dots opens a menu beside the rail: "Suite apps", this app first (marked current), then every other installed app with its mark, its name and its address, each a link that opens it in this tab. It draws nothing when no other app is known, so an app Yard did not install, or one installed alone, has no switcher (the list comes from Yard through `useSuiteApps`).
 * The menu works as a native one: it opens on the first other app, Arrow up and down wrap, Home and End jump, Escape and Tab close it, and focus returns to the button; a press outside closes it too. It is drawn in a portal so the rail's clipping cannot cut it.
 * `SuiteAppsList` is the same list for a phone, which has no rail: a "Suite apps" heading and the other apps as plain links (48 px rows), for an app's More menu or sheet, or its Settings page where it has no More. It also draws nothing without another app.
 * Needs the styles in `@frameer/ui/styles/shell.css` (`.fr-switch`).
 * Used by: the apps' rails (AppSwitcher) and phone More menus (SuiteAppsList).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { suiteMarkSvg, type SuiteApp } from '../icons/suiteMark';
import { RAIL_BUTTON } from './railStyles';
import type { SuiteLink } from './suiteApps';

export interface AppSwitcherProps {
  /** This app. */
  current: SuiteApp;
  /** The installed suite apps (`useSuiteApps`); this app may be among them, it is drawn once. */
  apps: readonly SuiteLink[];
  /** This app's own address, shown under its name; the page's origin when left out. */
  currentUrl?: string;
}

const NAMES: Record<SuiteApp, string> = { drift: 'Drift', lighthouse: 'Lighthouse', harbour: 'Harbour', yard: 'Yard', reel: 'Reel', hearth: 'Hearth' };

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function Mark({ app }: { app: SuiteApp }) {
  const prefix = `sw${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const svg = useMemo(() => suiteMarkSvg(app, 'full', prefix, { size: 30, label: '' }), [app, prefix]);
  return <span aria-hidden="true" className="fr-switch-mark" dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Dots() {
  return (
    <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true" fill="currentColor">
      {[4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
    </svg>
  );
}

export function AppSwitcher({ current, apps, currentUrl }: AppSwitcherProps) {
  const others = apps.filter((a) => a.app !== current);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  const toggle = () => {
    if (open) return close(false);
    const rect = button.current?.getBoundingClientRect();
    if (rect) setPlace({ left: rect.right + 12, bottom: Math.max(8, window.innerHeight - rect.bottom) });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('a[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, close]);

  if (others.length === 0) return null;

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('a[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(items.length - 1);
    else if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') return close(false);
    else return;
    event.preventDefault();
  };

  const here = currentUrl ?? (typeof window === 'undefined' ? '' : window.location.origin);
  return (
    <>
      <button ref={button} type="button" className={RAIL_BUTTON} aria-label="Switch app" title="Switch app" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} data-testid="app-switcher" onClick={toggle}>
        <Dots />
      </button>
      {open && place
        ? createPortal(
            <div ref={menu} id={menuId} className="fr-switch" style={{ left: place.left, bottom: place.bottom }}>
              <div className="fr-switch-head">Suite apps</div>
              <div className="fr-switch-item" aria-current="true">
                <Mark app={current} />
                <span className="min-w-0">
                  <span className="fr-switch-name block">{NAMES[current]}</span>
                  <span className="fr-switch-host block">{here ? `${host(here)} · this app` : 'This app'}</span>
                </span>
              </div>
              <div role="menu" aria-label="Suite apps" onKeyDown={onKey}>
                {others.map((a) => (
                  <a key={a.app} role="menuitem" href={a.url} className="fr-switch-item" data-testid={`app-switcher-${a.app}`} onClick={() => setOpen(false)}>
                    <Mark app={a.app} />
                    <span className="min-w-0">
                      <span className="fr-switch-name block">{a.name}</span>
                      <span className="fr-switch-host block">{host(a.url)}</span>
                    </span>
                  </a>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export interface SuiteAppsListProps extends AppSwitcherProps {
  /** The heading above the list; "Suite apps" by default. */
  heading?: string;
  /** Runs after a link is pressed (close the sheet or menu that holds the list). */
  onNavigate?: () => void;
}

/** The phone's app switcher: the other installed apps as links under a heading, for a More menu or sheet. Nothing without another app. */
export function SuiteAppsList({ current, apps, heading = 'Suite apps', onNavigate }: SuiteAppsListProps) {
  const others = apps.filter((a) => a.app !== current);
  const headingId = useId();
  if (others.length === 0) return null;
  return (
    <nav aria-labelledby={headingId} data-testid="suite-apps-list">
      <div id={headingId} className="fr-switch-head">
        {heading}
      </div>
      <ul className="m-0 list-none p-0">
        {others.map((a) => (
          <li key={a.app}>
            <a href={a.url} className="fr-switch-item" data-testid={`suite-apps-${a.app}`} onClick={onNavigate}>
              <Mark app={a.app} />
              <span className="min-w-0">
                <span className="fr-switch-name block">{a.name}</span>
                <span className="fr-switch-host block">{host(a.url)}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
