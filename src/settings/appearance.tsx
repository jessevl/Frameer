/**
 * @file appearance.tsx
 * @description The Appearance page's pictures, the same in every suite app: the theme as three cards with live previews (light, dark, match the system; a fourth, E-ink, for an app with an e-ink mode), each a miniature app painted with that theme's colours (`styles/density.css`, `.theme-swatch`), and the density as two cards (a stack of rows, roomy or tight). A card is a pressed button; the chosen one has the coral selection ring. Both save as they are picked.
 * `AppearanceSettings` is the whole page body: the theme cards, the density cards when the app has a density, then the app's own groups (Drift's sidebar Recent items) as children.
 * Used by: the apps' Settings › Appearance (and Harbour's Mail list rows).
 */
import type { ReactNode } from 'react';
import { GroupTitle } from './kit';

export type ThemeValue = 'light' | 'dark' | 'system';
export type DensityValue = 'comfortable' | 'compact';

const CARD_BASE = 'flex flex-col gap-2 rounded-[var(--radius-card)] p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

function selectedCard(on: boolean): string {
  return on ? 'bg-[var(--coral-soft)] shadow-[inset_0_0_0_2px_var(--coral)]' : 'shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[var(--hover)]';
}

/** One miniature app (sidebar card and stage) painted with a fixed theme's colours. */
function Swatch({ tone, className = '' }: { tone: 'light' | 'dark' | 'eink'; className?: string }) {
  return (
    <div data-swatch={tone} className={`theme-swatch flex gap-[5px] bg-[var(--sw-canvas)] p-1.5 ${className}`} aria-hidden="true">
      <div className="flex w-11 flex-col gap-1 rounded-lg bg-[var(--sw-side)] px-[5px] py-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--coral)]" />
        <span className="h-[5px] rounded-[3px] bg-[var(--sw-line)]" />
        <span className="h-[5px] rounded-[3px] bg-[var(--sw-line)]" />
        <span className="h-[5px] rounded-[3px] bg-[var(--coral-line)]" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 rounded-lg bg-[var(--sw-stage)] p-2.5">
        <span className="h-1.5 w-4/5 rounded-[3px] bg-[var(--sw-line)]" />
        <span className="h-1.5 w-4/5 rounded-[3px] bg-[var(--sw-line)]" />
        <span className="h-1.5 w-4/5 rounded-[3px] bg-[var(--sw-line)]" />
      </div>
    </div>
  );
}

function ThemeCard({ value, label, current, onPick }: { value: ThemeValue; label: string; current: ThemeValue | null; onPick: (theme: ThemeValue) => void }) {
  const on = value === current;
  return (
    <button type="button" aria-pressed={on} onClick={() => onPick(value)} className={`${CARD_BASE} ${selectedCard(on)}`}>
      <span className="relative block h-[110px] overflow-hidden rounded-xl max-sm:h-[84px]" aria-hidden="true">
        {value === 'system' ? (
          <>
            <Swatch tone="light" className="absolute inset-0 h-full" />
            <Swatch tone="dark" className="absolute inset-0 h-full [clip-path:polygon(100%_0,100%_100%,0_100%)]" />
          </>
        ) : (
          <Swatch tone={value} className="h-full" />
        )}
      </span>
      <span className="px-0.5 text-[13.5px] font-semibold text-[var(--ink)]">{label}</span>
    </button>
  );
}

/** The e-ink card (Lighthouse's mode): a paper-white miniature with black lines, pressed while e-ink is on. */
function EinkCard({ on, onPick }: { on: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className={`${CARD_BASE} ${selectedCard(on)}`}>
      <span className="relative block h-[110px] overflow-hidden rounded-xl max-sm:h-[84px]" aria-hidden="true">
        <Swatch tone="eink" className="h-full" />
      </span>
      <span className="px-0.5 text-[13.5px] font-semibold text-[var(--ink)]">E-ink</span>
    </button>
  );
}

/**
 * The theme as three picture cards under the kit's small heading. With `eink` (an app with an e-ink mode) a fourth card
 * picks it; while it is on, none of the three is pressed (two by two on a phone).
 */
export function ThemeCards({ value, onChange, title = 'Theme', eink }: { value: ThemeValue; onChange: (theme: ThemeValue) => void; title?: string; eink?: { on: boolean; onPick: () => void } }) {
  const current = eink?.on ? null : value;
  const pick = (theme: ThemeValue) => onChange(theme);
  return (
    <section aria-label={title} className="space-y-1.5">
      <GroupTitle>{title}</GroupTitle>
      <div className={`grid gap-3.5 max-sm:gap-2 ${eink ? 'grid-cols-4 max-sm:grid-cols-2' : 'grid-cols-3'}`}>
        <ThemeCard value="light" label="Light" current={current} onPick={pick} />
        <ThemeCard value="dark" label="Dark" current={current} onPick={pick} />
        <ThemeCard value="system" label="Match the system" current={current} onPick={pick} />
        {eink ? <EinkCard on={eink.on} onPick={eink.onPick} /> : null}
      </div>
    </section>
  );
}

/** A little stack of rows, tight or roomy, that shows what the density does. */
export function DensityCard({ value, label, current, onPick }: { value: DensityValue; label: string; current: DensityValue; onPick: (density: DensityValue) => void }) {
  const on = value === current;
  const bars = value === 'comfortable' ? 3 : 4;
  return (
    <button type="button" aria-pressed={on} onClick={() => onPick(value)} className={`${CARD_BASE} flex-1 ${value === 'comfortable' ? 'gap-1.5' : 'gap-[3px]'} ${selectedCard(on)}`}>
      {Array.from({ length: bars }, (_, index) => (
        <span key={index} aria-hidden="true" className={`block rounded bg-[var(--paper-3)] ${value === 'comfortable' ? 'h-3' : 'h-2'}`} />
      ))}
      <span className="mt-1 text-[13px] font-semibold text-[var(--ink)]">{label}</span>
    </button>
  );
}

/** The density as two cards (Comfortable, Compact) under the kit's small heading. */
export function DensityCards({ value, onChange, title = 'Density' }: { value: DensityValue; onChange: (density: DensityValue) => void; title?: string }) {
  return (
    <section aria-label={title} className="space-y-1.5">
      <GroupTitle>{title}</GroupTitle>
      <div className="flex gap-2.5">
        <DensityCard value="comfortable" label="Comfortable" current={value} onPick={onChange} />
        <DensityCard value="compact" label="Compact" current={value} onPick={onChange} />
      </div>
    </section>
  );
}

export interface AppearanceSettingsProps {
  theme: ThemeValue;
  onTheme: (theme: ThemeValue) => void;
  /** The density cards show when both are given (an app without a density leaves them out). */
  density?: DensityValue;
  onDensity?: (density: DensityValue) => void;
  /** An app with an e-ink mode: the fourth theme card (see `ThemeCards`). */
  eink?: { on: boolean; onPick: () => void };
  /** The app's own groups under the cards, such as Drift's sidebar Recent items. */
  children?: ReactNode;
}

/** Settings › Appearance: the theme as cards, the density as cards, then the app's own groups. All save on this device as they are picked. */
export function AppearanceSettings({ theme, onTheme, density, onDensity, eink, children }: AppearanceSettingsProps) {
  return (
    <div className="space-y-6" data-testid="appearance-settings">
      <ThemeCards value={theme} onChange={onTheme} eink={eink} />
      {density !== undefined && onDensity ? <DensityCards value={density} onChange={onDensity} /> : null}
      {children}
    </div>
  );
}
