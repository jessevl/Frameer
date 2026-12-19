/**
 * @file kit.tsx
 * @description The parts every suite Settings page is built from: a page's or row's neutral icon tile, the small heading over a group, groups of 52 px rows on one card (an icon tile, the name, an optional hint, the current value on the right, a chevron), rows that open in place to show their fields only when asked, a switch for a row's right side, and a quiet note for loading and error lines. Icons tell pages and rows apart, never colour: every tile has the same quiet fill. Coral is only for a switch that is on (and the Save button, in classes.ts). On a phone every control is at least 44 px tall.
 * Used by: the suite apps' Settings pages, SettingsPageFrame, PhoneSettingsList and the rows in rows.tsx.
 */
import { useId, useState, type ReactNode } from 'react';
import { LineIcon, type LineName } from '@frameer/icons/LineIcon';
import { AppLink } from '@frameer/shell/AppLink';

/** A rounded neutral tile with an icon: the same quiet fill on every page and row. */
export function IconTile({ line, size = 28 }: { line: LineName; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex flex-none items-center justify-center bg-[var(--paper-3)] text-[var(--ink-2)]"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
    >
      <LineIcon name={line} size={Math.round(size * 0.6)} inherit />
    </span>
  );
}

/** The small heading over a group, also used over a page part that is not rows (theme pictures, statistics). */
export function GroupTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  if (action) {
    return (
      <div className="flex items-center gap-2 px-1">
        <h2 className="min-w-0 flex-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">{children}</h2>
        {/* The action keeps its own width: a segmented "24 h · 7 days" never wraps under a long heading. */}
        <div className="flex-none whitespace-nowrap">{action}</div>
      </div>
    );
  }
  return <h2 className="px-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">{children}</h2>;
}

export interface GroupProps {
  title?: string;
  /** A quiet control right of the heading (a segmented "24 h · 7 d", "Catch up now"). */
  action?: ReactNode;
  /** One short line under the card. */
  foot?: ReactNode;
  children: ReactNode;
  /** The region's name when there is no title, or when it should differ from it. */
  label?: string;
  testId?: string;
}

/** A group of rows on one card, with an optional small heading above it and one short line below. */
export function Group({ title, action, foot, children, label, testId }: GroupProps) {
  return (
    <section aria-label={label ?? title} className="space-y-1.5" data-testid={testId}>
      {title ? <GroupTitle action={action}>{title}</GroupTitle> : null}
      <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--paper)] shadow-[0_0_0_1px_var(--line)]">{children}</div>
      {foot ? <div className="px-1 text-[12.5px] text-[var(--ink-2)]">{foot}</div> : null}
    </section>
  );
}

export interface RowProps {
  line?: LineName;
  /** A picture in place of the tile (an avatar). */
  lead?: ReactNode;
  label: ReactNode;
  /** One short line under the name. */
  hint?: ReactNode;
  /** What is set now, on the right. */
  value?: ReactNode;
  /** A control on the right (a switch, a segmented choice, a button): the row then has no chevron. */
  control?: ReactNode;
  /** On a phone the control goes under the name, full width (a segmented choice or a slider that needs the room). */
  stack?: boolean;
  /** Fields shown in place when the row is opened. */
  children?: ReactNode;
  onClick?: () => void;
  /** The row is a link to another page. */
  href?: string;
  /** With `href`: the link leaves the app (Yard's account page) and opens in a new tab. */
  external?: boolean;
  /** Opened or closed from outside (a saved form closes its row); `onOpenChange` hears the row's own taps. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** A destructive row: its name in the red ink. */
  danger?: boolean;
  /** The row's accessible name when the label is not plain words, or not a good name ("Change Mila"). */
  name?: string;
  testId?: string;
  /** Struck through and quiet (a revoked device). */
  off?: boolean;
}

const ROW = 'flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2 text-left max-sm:px-3';
const ROW_ACTIVE = 'rounded-2xl outline-none hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]';

/** One row of a group. With children it opens in place (a chevron that turns); with `control` it holds the control; with `href` or `onClick` it leads somewhere. */
export function Row({ line, lead, label, hint, value, control, stack, children, onClick, href, external, open: openProp, onOpenChange, danger, name, testId, off }: RowProps) {
  const [openSelf, setOpenSelf] = useState(false);
  const open = openProp ?? openSelf;
  const id = useId();
  const opens = children !== undefined;
  const acts = opens || onClick !== undefined || href !== undefined;
  const toggle = () => {
    setOpenSelf(!open);
    onOpenChange?.(!open);
  };
  const hasValue = value !== undefined && value !== null;
  // A row with its own name (`Change Mila`) is named by it and described by its hint and value, rather than given an
  // aria-label its visible words would not match (WCAG 2.5.3): the name is read, the row's words are its description.
  const described = name ? [hint ? `${id}-hint` : '', hasValue ? `${id}-value` : ''].filter(Boolean).join(' ') || undefined : undefined;
  const head = (
    <>
      {name ? <span className="sr-only">{name}</span> : null}
      {lead ?? (line ? <IconTile line={line} size={href ? 30 : 28} /> : null)}
      <span className="min-w-0 flex-1" aria-hidden={name ? true : undefined}>
        <span className={`block truncate text-[14px] ${danger ? 'text-[var(--hue-red-ink)]' : off ? 'text-[var(--ink-2)] line-through' : 'text-[var(--ink)]'}`}>{label}</span>
        {hint ? (
          <span id={`${id}-hint`} className="block truncate text-[12.5px] text-[var(--ink-2)]">
            {hint}
          </span>
        ) : null}
      </span>
      {hasValue ? (
        <span id={`${id}-value`} aria-hidden={name ? true : undefined} className="max-w-[45%] truncate text-right text-[13.5px] text-[var(--ink-2)]">
          {value}
        </span>
      ) : null}
      {control !== undefined && !stack ? control : null}
      {acts && control === undefined ? (
        <span aria-hidden="true" className={`flex-none text-[var(--ink-3)] transition-transform duration-150 ${opens && open ? 'rotate-90' : ''}`}>
          <LineIcon name={external ? 'opentab' : 'chevronright'} size={16} inherit />
        </span>
      ) : null}
    </>
  );
  return (
    <div data-testid={testId}>
      {href ? (
        external ? (
          <a href={href} target="_blank" rel="noreferrer" aria-describedby={described} className={`${ROW} ${ROW_ACTIVE}`}>
            {head}
          </a>
        ) : (
          <AppLink href={href} aria-describedby={described} className={`${ROW} ${ROW_ACTIVE}`}>
            {head}
          </AppLink>
        )
      ) : acts && control === undefined ? (
        <button type="button" aria-describedby={described} aria-expanded={opens ? open : undefined} aria-controls={opens ? id : undefined} onClick={opens ? toggle : onClick} className={`${ROW} ${ROW_ACTIVE}`}>
          {head}
        </button>
      ) : stack && control !== undefined ? (
        // A stacked control sits right of the name on a wide screen and under it, full width, on a phone.
        <div className={`${ROW} flex-wrap max-sm:gap-y-2`}>
          {head}
          <div className="flex-none max-sm:w-full max-sm:pb-1 max-sm:pl-10">{control}</div>
        </div>
      ) : (
        <div className={ROW}>{head}</div>
      )}
      {opens && open ? (
        <div id={id} role="group" aria-label={name ?? (typeof label === 'string' ? label : undefined)} className="space-y-3 px-3.5 pb-3.5 pl-[56px] max-sm:px-3">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** A switch for a row's right side: a 26 px track in a 44 px tall target, so a thumb hits it on a phone. */
export function Switch({ on, onChange, label, disabled = false, testId }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!on)}
      className="group -my-2 flex h-11 w-[52px] flex-none items-center justify-center rounded-full outline-none disabled:opacity-50"
    >
      <span aria-hidden="true" className={`relative h-[26px] w-[44px] rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-[var(--focus-ring)] ${on ? 'bg-[var(--coral)]' : 'bg-[var(--line-2)]'}`}>
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-[var(--paper)] shadow-[var(--shadow-pill)] transition-[left] ${on ? 'left-[21px]' : 'left-[3px]'}`} />
      </span>
    </button>
  );
}

/** A one-line note in place of a page or a group: loading (`status`), a failure (`alert`) or a plain fact. */
export function Note({ children, role, testId }: { children: ReactNode; role?: 'status' | 'alert'; testId?: string }) {
  return (
    <p role={role} data-testid={testId} className="px-1 text-[13.5px] text-[var(--ink-2)]">
      {children}
    </p>
  );
}
