/**
 * @file stats.tsx
 * @description The statistics of a Settings page (storage used, items, background work, an app's AI use): a heading with an optional range choice (`StatsGroup`), tiles with an icon, a large number, a short label and line and an optional sparkline (`StatTiles`, `StatTile`, `Sparkline`), and a list of quantities as one-hue bars with their numbers beside them (`StatBars`). Every number is in words; the marks are one neutral hue (the data is one series), never coral and never colour alone. A sparkline shows each point's value on hover (its tooltip) and says the range in its name.
 * Used by: the suite apps' Settings pages (Storage, Photos, Compass).
 */
import { useId, type ReactNode } from 'react';
import type { LineName } from '@frameer/icons/LineIcon';
import { GroupTitle, IconTile } from './kit';

/** A page part of statistics: its small heading (with a range choice on its right) and the tiles or bars under it. */
export function StatsGroup({ title, action, foot, children, testId }: { title: string; action?: ReactNode; foot?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section aria-label={title} className="space-y-1.5" data-testid={testId}>
      <GroupTitle action={action}>{title}</GroupTitle>
      {children}
      {foot ? <div className="px-1 text-[12.5px] text-[var(--ink-2)]">{foot}</div> : null}
    </section>
  );
}

/** Tiles side by side: two on a phone, up to four on a wide screen. */
export function StatTiles({ children, columns = 3, label }: { children: ReactNode; columns?: 2 | 3 | 4; label?: string }) {
  const wide = columns === 4 ? 'sm:grid-cols-4' : columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2';
  return (
    <ul aria-label={label} className={`grid grid-cols-2 gap-2.5 ${wide}`}>
      {children}
    </ul>
  );
}

export interface StatTileProps {
  line?: LineName;
  label: string;
  /** The number, already in words ("2.4 GB", "1,204"). */
  value: ReactNode;
  /** One short line under it ("of 10 GB", "in 214 files"). */
  hint?: ReactNode;
  /** A sparkline under the number. */
  trend?: SparklineProps;
  testId?: string;
}

/** One figure on a card: the icon and label, the number large, a line under it, a sparkline when there is a series. */
export function StatTile({ line, label, value, hint, trend, testId }: StatTileProps) {
  return (
    <li data-testid={testId} className="flex min-w-0 flex-col gap-1 rounded-2xl bg-[var(--paper)] px-3.5 py-3 shadow-[0_0_0_1px_var(--line)]">
      <span className="flex items-center gap-2">
        {line ? <IconTile line={line} size={22} /> : null}
        <span className="min-w-0 truncate text-[12.5px] text-[var(--ink-2)]">{label}</span>
      </span>
      <span className="truncate text-[22px] font-[650] leading-tight tracking-[-0.015em] tabular-nums text-[var(--ink)]">{value}</span>
      {hint ? <span className="truncate text-[12px] text-[var(--ink-2)]">{hint}</span> : null}
      {trend ? <Sparkline {...trend} /> : null}
    </li>
  );
}

export interface SparklinePoint {
  /** What the point is ("Mon 14", "14:00"), for its tooltip. */
  at: string;
  value: number;
}

export interface SparklineProps {
  points: readonly SparklinePoint[];
  /** What the series is ("Requests per hour"), for the name. */
  label: string;
  format?: (value: number) => string;
  height?: number;
}

const W = 100;

/** A small line of a series over time, one neutral hue on a faint area; hover a point for its value. Drawn only with two points or more. */
export function Sparkline({ points, label, format = (v) => v.toLocaleString(), height = 30 }: SparklineProps) {
  const id = useId();
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const step = W / (points.length - 1);
  const y = (v: number) => height - 2 - ((v - min) / span) * (height - 4);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ');
  const area = `${line} L${W},${height} L0,${height} Z`;
  const peak = points.reduce((a, b) => (b.value > a.value ? b : a));
  const name = `${label}: ${format(values[0] ?? 0)} to ${format(values[values.length - 1] ?? 0)}, highest ${format(peak.value)} (${peak.at})`;
  return (
    <svg role="img" aria-labelledby={id} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="mt-1 block w-full overflow-visible" style={{ height }}>
      <title id={id}>{name}</title>
      <path d={area} fill="var(--paper-3)" />
      <path d={line} fill="none" stroke="var(--ink-2)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => (
        // A hit target as wide as the point's share of the line, so hovering anywhere near it shows the value.
        <rect key={p.at + String(i)} x={Math.max(0, i * step - step / 2)} y={0} width={step} height={height} fill="transparent" className="hover:fill-[var(--hover)]">
          <title>{`${p.at}: ${format(p.value)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

export interface StatBar {
  id: string;
  label: string;
  value: number;
  /** One short line beside the name ("214 items"). */
  hint?: string;
  line?: LineName;
}

/** Quantities side by side as one-hue bars on one card, each with its name and its number in words; the bars share one scale (the largest, or `total`). */
export function StatBars({ label, bars, format = (v) => v.toLocaleString(), total, testId }: { label: string; bars: readonly StatBar[]; format?: (value: number) => string; total?: number; testId?: string }) {
  const scale = Math.max(total ?? 0, ...bars.map((b) => b.value), 1);
  return (
    <ul aria-label={label} data-testid={testId} className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--paper)] shadow-[0_0_0_1px_var(--line)]">
      {bars.map((bar) => {
        const share = Math.max(bar.value > 0 ? 2 : 0, Math.round((bar.value / scale) * 100));
        return (
          <li key={bar.id} className="flex min-h-[44px] items-center gap-3 px-3.5 py-2 max-sm:px-3">
            {bar.line ? <IconTile line={bar.line} size={24} /> : null}
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--ink)]">{bar.label}</span>
                {bar.hint ? <span className="flex-none text-[12px] text-[var(--ink-2)]">{bar.hint}</span> : null}
                <span className="w-[72px] flex-none text-right text-[13px] tabular-nums text-[var(--ink)]">{format(bar.value)}</span>
              </span>
              <span aria-hidden="true" className="block h-1.5 rounded-full bg-[var(--paper-3)]">
                <span className="block h-full rounded-full bg-[var(--ink-2)]" style={{ width: `${share}%` }} />
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
