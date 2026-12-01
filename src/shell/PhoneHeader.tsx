/**
 * @file PhoneHeader.tsx
 * @description The phone's docked bar, the desktop DockedBar's counterpart (owner, 2026-12-01): edge to edge under the status bar, translucent with a hairline. At the left the app's mark (`leading`, 30 px) or, on a nested page, a back chevron (never the parent's name: the title beside it says where you are); then the title, always shown; then `status` (the sync dot, SyncDot) right after it; at the right `actions` and the tools (`tools`: `PhoneTool` buttons) as flat 44 px icons, at most three. Under the bar the large title with an optional subtitle; scrolling the stage collapses it (`useLargeTitleScroll`).
 * Per-app differences are props: `largeTitle` (off for a screen with its own heading), `compact` (no large title: Lighthouse), `center` (replaces the title, for a screen that draws its own), `decorative` (the large title is an aria-hidden `h2`, as Drift's, because the page has its own heading), `headingId` (`stage-title` by default), `onSubtitle` (the subtitle opens something and is drawn as a button), `scrollKey` (the route; restarts the scroll tracking).
 * Needs the styles in `@frameer/ui/styles/phone.css`.
 * Used by: the app shell's phone layout.
 */
import { forwardRef, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { ChromeIcon } from '@frameer/components/ui/ChromeIcons';
import { AppLink } from './AppLink';
import { useLargeTitleScroll } from './largeTitle';

export interface PhoneBack {
  /** The button's accessible name ("Back to Inbox"); the chevron is drawn alone. */
  label: string;
  onClick: () => void;
}

export interface PhoneHeaderProps {
  title: string;
  subtitle?: string;
  onSubtitle?: () => void;
  /** The subtitle button's accessible name reads "<label>: <subtitle>"; the title when left out (Lighthouse names it "Today"). */
  subtitleLabel?: string;
  /** `data-testid` of the subtitle (the button or the quiet line). */
  subtitleTestId?: string;
  /** Which scrollers collapse the large title: a selector they match, or a predicate; every scroller when left out (a horizontal strip then needs one). */
  scrollers?: string | ((element: HTMLElement) => boolean);
  /** The mark at the row's start; replaced by `back` on a nested page. */
  leading?: ReactNode;
  back?: PhoneBack;
  /** Drawn right after the title: the sync dot (SyncDot). */
  status?: ReactNode;
  actions?: ReactNode;
  /** The tools at the right, `PhoneTool` buttons; none when left out. */
  tools?: ReactNode;
  center?: ReactNode;
  compact?: boolean;
  largeTitle?: boolean;
  decorative?: boolean;
  headingId?: string;
  scrollKey?: string;
  /** The stage's selector, the closest element that holds the header. */
  scrollRoot?: string;
}

export function PhoneHeader({ title, subtitle, onSubtitle, subtitleLabel, subtitleTestId, scrollers, leading, back, status, actions, tools, center, compact = false, largeTitle = true, decorative = false, headingId = 'stage-title', scrollKey = '', scrollRoot = 'main' }: PhoneHeaderProps) {
  const ref = useRef<HTMLElement>(null);
  const large = largeTitle && !compact;
  useLargeTitleScroll(ref, large, scrollKey, scrollRoot, scrollers);
  const Heading = decorative ? 'h2' : 'h1';
  return (
    <>
      <header ref={ref} className="fr-phead" data-mobile-head data-testid="phone-header">
        <div className="fr-phead-row">
          {back ? (
            <button type="button" className="fr-pb" onClick={back.onClick} aria-label={back.label}>
              <ChromeIcon name="chevronLeft" aria-hidden="true" className="h-[22px] w-[22px] flex-none" />
            </button>
          ) : leading ? (
            <span className="fr-phead-lead">{leading}</span>
          ) : null}
          {center ?? (
            <span className="fr-phead-title" aria-hidden={large ? true : undefined} data-testid="phone-title">
              {title}
            </span>
          )}
          {status}
          <span className="fr-phead-space" />
          {actions}
          {tools ? (
            <div role="toolbar" aria-label="Tools" className="fr-ptools">
              {tools}
            </div>
          ) : null}
        </div>
      </header>
      {large ? (
        <div className="fr-lt" data-testid="large-title" style={{ ['--lt-h' as string]: subtitle ? '76px' : '46px' }}>
          <Heading id={decorative ? undefined : headingId} aria-hidden={decorative || undefined}>
            {title}
          </Heading>
          {subtitle && onSubtitle ? (
            <button type="button" className="fr-lt-sub" aria-haspopup="dialog" aria-label={`${subtitleLabel ?? title}: ${subtitle}`} data-testid={subtitleTestId} onClick={onSubtitle}>
              {subtitle}
              <ChromeIcon name="chevronDown" aria-hidden="true" className="h-3 w-3" />
            </button>
          ) : subtitle ? (
            <span className="fr-lt-sub" data-quiet data-testid={subtitleTestId}>{subtitle}</span>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export interface PhoneToolProps {
  label: string;
  /** Gets the click event, so an app can anchor a menu on `event.currentTarget`. */
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  href?: string;
  children: ReactNode;
  'aria-haspopup'?: 'dialog' | 'menu';
  'aria-expanded'?: boolean;
}

/** One tool of the bar, a flat 44 px icon: a link with `href`, else a button. `label` is its name; the icon is the children. The ref reaches the element drawn (the button, or the link). */
export const PhoneTool = forwardRef<HTMLElement, PhoneToolProps>(function PhoneTool({ label, onClick, href, children, ...rest }, ref) {
  if (href !== undefined) {
    return (
      <AppLink ref={ref as Ref<HTMLAnchorElement>} href={href} className="fr-pt" aria-label={label} onClick={onClick}>
        {children}
      </AppLink>
    );
  }
  return (
    <button ref={ref as Ref<HTMLButtonElement>} type="button" className="fr-pt" onClick={onClick} aria-label={label} {...rest}>
      {children}
    </button>
  );
});
