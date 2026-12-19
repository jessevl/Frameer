/**
 * @file nav.tsx
 * @description How a person finds a Settings page: the search box, the pane's list (the groups under kickers, each page a row with its plain icon, the open one current; while the box has text the matching settings replace the pages and following one clears it) and the phone's list (the search box, then the groups as cards of rows with neutral icon tiles, or the matching settings). The current row is Drift's current tree row: a coral-soft fill, coral ink and a hairline ring.
 * Used by: the apps' Settings pane and their phone `/settings` list.
 */
import { useState } from 'react';
import { useLocation } from '@tanstack/react-router';
import { LineIcon } from '@frameer/icons/LineIcon';
import { AppLink } from '@frameer/shell/AppLink';
import { Group, Note, Row } from './kit';
import { searchSettings, type SettingEntry, type SettingsGroupDef } from './model';

/** The settings search box: the pane's and the phone list's (44 px with 16 px text on a phone). Escape clears it first. */
export function SettingsSearchBox({ query, onQuery }: { query: string; onQuery: (query: string) => void }) {
  return (
    <div className="relative mb-1 mt-0.5">
      <LineIcon name="search" size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-2)]" />
      <input
        type="search"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && query) {
            event.stopPropagation();
            onQuery('');
          }
        }}
        aria-label="Search settings"
        placeholder="Search settings"
        className="h-9 max-md:h-11 max-md:text-base w-full rounded-[var(--radius-tree)] border border-[var(--line)] bg-[var(--paper)] pl-8 pr-2 text-[13px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-2)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
      />
    </div>
  );
}

export interface SettingsNavProps<Id extends string> {
  /** The groups this person sees. */
  groups: ReadonlyArray<SettingsGroupDef<Id>>;
  /** Every searchable setting; only those on a page in `groups` are found. */
  entries: ReadonlyArray<SettingEntry<Id>>;
  /** Each page's label by its id (for "Theme · Appearance"). */
  labels: Record<Id, string>;
  href: (id: Id) => string;
  /** A number beside a page (Reel's problems that need someone, on Health), with the words a screen reader says for it. */
  badges?: Partial<Record<Id, SettingsBadge>>;
}

export interface SettingsBadge {
  count: number;
  /** What the number means ("2 need you"). */
  label: string;
}

/** A page's number: a small neutral pill, left out at 0; a screen reader hears its words, after the page's name. */
function Badge({ badge }: { badge: SettingsBadge | undefined }) {
  if (!badge || badge.count <= 0) return null;
  return (
    <span className="inline-grid h-[18px] min-w-[18px] flex-none place-items-center rounded-full bg-[var(--paper-3)] px-1.5 text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
      <span aria-hidden="true">{badge.count}</span>
      <span className="sr-only">, {badge.label}</span>
    </span>
  );
}

/** The search text belongs to the page it was typed on: following a link (a page or a match) starts over with every page showing. */
function useSettingsQuery(): [string, (query: string) => void] {
  const { pathname } = useLocation();
  const [typed, setTyped] = useState({ query: '', at: pathname });
  return [typed.at === pathname ? typed.query : '', (query) => setTyped({ query, at: pathname })];
}

function matches<Id extends string>(query: string, { groups, entries, labels }: Pick<SettingsNavProps<Id>, 'groups' | 'entries' | 'labels'>) {
  const visible = new Set<string>(groups.flatMap((group) => group.sections.map((section) => section.id)));
  return searchSettings(query, labels, entries).filter((entry) => visible.has(entry.section));
}

function lineOf<Id extends string>(groups: ReadonlyArray<SettingsGroupDef<Id>>, id: Id) {
  return groups.flatMap((group) => group.sections).find((section) => section.id === id)?.line ?? 'settings';
}

const ROW = 'icon-hv flex h-[var(--tree-row-h)] min-w-0 items-center gap-[9px] rounded-[var(--radius-tree)] px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';
const CURRENT = 'bg-[var(--coral-soft)] font-medium text-[var(--coral-ink)] shadow-[inset_0_0_0_1px_var(--coral-line)]';
const IDLE = 'text-[var(--ink)] hover:bg-[var(--hover)]';

function Kicker({ title }: { title: string }) {
  return <h3 className="px-2 pb-1 pt-3.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-2)]">{title}</h3>;
}

function NavLink({ href, line, label, current, badge }: { href: string; line: Parameters<typeof LineIcon>[0]['name']; label: string; current: boolean; badge?: SettingsBadge }) {
  return (
    <li>
      <AppLink href={href} aria-current={current ? 'page' : undefined} className={`${ROW} ${current ? CURRENT : IDLE}`}>
        <LineIcon name={line} size={18} className="flex-shrink-0" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <Badge badge={badge} />
      </AppLink>
    </li>
  );
}

/** The pane's search box and the pages (or the matching settings), with plain icons. */
export function SettingsNav<Id extends string>(props: SettingsNavProps<Id>) {
  const { groups, labels, href, badges } = props;
  const { pathname } = useLocation();
  const [query, setQuery] = useSettingsQuery();
  const searching = query.trim() !== '';
  const results = searching ? matches(query, props) : [];
  return (
    <>
      <SettingsSearchBox query={query} onQuery={setQuery} />
      <nav aria-label="Settings" className="-mx-2.5 min-h-0 flex-1 overflow-y-auto px-2.5 py-0.5">
        {searching ? (
          results.length === 0 ? (
            <p className="px-2 py-3 text-[13px] text-[var(--ink-2)]">No settings match &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <section aria-label="Matching settings">
              <Kicker title="Matching settings" />
              <ul className="flex flex-col gap-0.5">
                {results.map((entry) => (
                  <NavLink key={`${entry.section}-${entry.label}`} href={href(entry.section)} line={lineOf(groups, entry.section)} label={`${entry.label} · ${labels[entry.section]}`} current={pathname === href(entry.section)} />
                ))}
              </ul>
            </section>
          )
        ) : (
          groups.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <Kicker title={group.title} />
              <ul className="flex flex-col gap-0.5">
                {group.sections.map((s) => (
                  <NavLink key={s.id} href={href(s.id)} line={s.line} label={s.label} current={pathname === href(s.id)} badge={badges?.[s.id]} />
                ))}
              </ul>
            </section>
          ))
        )}
      </nav>
    </>
  );
}

/** The phone's list of pages, or of the settings matching what is typed. */
export function PhoneSettingsList<Id extends string>(props: SettingsNavProps<Id>) {
  const { groups, labels, href, badges } = props;
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const results = searching ? matches(query, props) : [];
  return (
    <div className="space-y-5">
      <SettingsSearchBox query={query} onQuery={setQuery} />
      {!searching ? (
        groups.map((group) => (
          <Group key={group.title} title={group.title}>
            {group.sections.map((s) => (
              <Row key={s.id} href={href(s.id)} line={s.line} label={s.label} value={badges?.[s.id]?.count ? <Badge badge={badges[s.id]} /> : undefined} />
            ))}
          </Group>
        ))
      ) : results.length === 0 ? (
        <Note>No settings match &ldquo;{query.trim()}&rdquo;.</Note>
      ) : (
        <Group title="Matching settings">
          {results.map((entry) => (
            <Row key={`${entry.section}-${entry.label}`} href={href(entry.section)} line={lineOf(groups, entry.section)} label={entry.label} hint={labels[entry.section]} />
          ))}
        </Group>
      )}
    </div>
  );
}
