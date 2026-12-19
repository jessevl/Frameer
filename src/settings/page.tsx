/**
 * @file page.tsx
 * @description One Settings page on the stage: a centred column (a reading column, or the stage's width for a wide page) that opens with the page's 44 px neutral icon tile left of a 22 px title and its one line, then the page. Below 768 px the phone's large title is the only title, so the page's heading gives way and the line stays. The page sits 12 px from a phone's sides.
 * Used by: the apps' settings pages (their `/settings/<section>` route).
 */
import type { ReactNode } from 'react';
import type { LineName } from '@frameer/icons/LineIcon';
import { IconTile } from './kit';

export interface SettingsPageFrameProps {
  title: string;
  description: string;
  line: LineName;
  /** The stage's width (a plan of the week) instead of the 680 px reading column. */
  wide?: boolean;
  /** The heading's id, when the app's shell names the stage by it (`aria-labelledby`). */
  titleId?: string;
  children: ReactNode;
}

export function SettingsPageFrame({ title, description, line, wide = false, titleId, children }: SettingsPageFrameProps) {
  return (
    <section aria-label={titleId ? undefined : title} aria-labelledby={titleId} data-settings-page="" className={`mx-auto ${wide ? 'max-w-[1160px]' : 'max-w-[680px]'} px-8 pb-28 pt-[30px] max-sm:px-3 max-sm:pt-3`}>
      <header className="mb-6 flex items-center gap-3.5">
        <IconTile line={line} size={44} />
        <div className="min-w-0">
          <h1 id={titleId} className="max-md:hidden text-[22px] font-[650] tracking-[-0.015em] text-[var(--ink)]">
            {title}
          </h1>
          <p className="text-[13.5px] text-[var(--ink-2)]">{description}</p>
        </div>
      </header>
      {children}
    </section>
  );
}
