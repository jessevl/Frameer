/**
 * @file AiMark.tsx
 * @description The AI mark: every piece of machine-written text in the suite wears it, so a person always knows what the
 * machine wrote and what a person wrote. Always three things together, never colour alone: the spark (`AiSpark`), the
 * `--ai-fill` tint as a fill, and a short label the app passes ("AI summary", "Gist by AI", "Looks like"). Machine text
 * is set in the sans even where the author's text is in the reading serif. The spark and label open `AiSheet`: who wrote
 * it, from what, that it can be wrong, and the app's actions (a popover on a desktop, a sheet on a phone).
 * `AiBlock` is a block of machine text, `AiInline` the one-line form for list rows, `AiChip` a suggestion to take,
 * `AiCite` a cited source, and `ProvenanceLine` the plain line a taken suggestion keeps instead of the mark.
 * Styles: styles/ai.css; tokens `--ai`, `--ai-fill`, `--ai-line` in styles/tokens.css. Rules: docs/components.md, "AI mark".
 * Used by: Lighthouse, Harbour and Drift, for the text the Compass companion service writes.
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { FloatingSurface } from '../FloatingSurface';
import { LineIcon } from '@frameer/icons/LineIcon';

/** Something the person can do from the sheet: open the source, show the original, hide these texts. */
export interface AiAction {
  label: string;
  onSelect?: () => void;
  /** Render a link instead of a button. */
  href?: string;
  /** A small glyph before the words (a line icon, 16 px). */
  icon?: ReactNode;
}

/** Where a machine text came from, for the sheet. */
export interface AiProvenance {
  /** The model that wrote it, as people know it ("Qwen3.5 4B"). */
  model?: ReactNode;
  /** What it was written from ("this story", "the 6 mails in this thread"). */
  source?: ReactNode;
  /** Replaces the whole sentence when the app needs other words. */
  note?: ReactNode;
  actions?: AiAction[];
}

const SAYS_AI = /\bAI\b/;

/** The accessible name of a machine text: the label, with "written by AI" when the label does not say AI itself. */
export function aiName(label: string): string {
  return SAYS_AI.test(label) ? label : `${label}, written by AI`;
}

// A four-point star with drawn-in sides, the shape of the line set's sparkle (icons/line/photo), filled.
const r2 = (n: number) => Math.round(n * 100) / 100;
const star4 = (cx: number, cy: number, r: number) =>
  `M${cx} ${r2(cy - r)}c${r2(r * 0.18)} ${r2(r * 0.6)} ${r2(r * 0.4)} ${r2(r * 0.82)} ${r} ${r}` +
  `c${r2(-r * 0.6)} ${r2(r * 0.18)} ${r2(-r * 0.82)} ${r2(r * 0.4)} ${-r} ${r}` +
  `c${r2(-r * 0.18)} ${r2(-r * 0.6)} ${r2(-r * 0.4)} ${r2(-r * 0.82)} ${-r} ${-r}` +
  `c${r2(r * 0.6)} ${r2(-r * 0.18)} ${r2(r * 0.82)} ${r2(-r * 0.4)} ${r} ${-r}Z`;
const SPARK_MAIN = star4(10, 13.5, 8.5);
const SPARK_SMALL = star4(19, 5, 3.4);

export interface AiSparkProps {
  size?: number;
  /** Name the glyph for assistive tech; without it the glyph is decorative (the label beside it names the text). */
  label?: string;
  className?: string;
}

/** The spark: a four-point star and a small one beside it, in `currentColor` (the `--ai` colour inside the mark). */
export function AiSpark({ size = 14, label, className }: AiSparkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      className={`fr-ai-spark${className ? ` ${className}` : ''}`}
      data-ai-spark=""
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false })}
    >
      <path d={SPARK_MAIN} />
      <path className="fr-ai-spark-tw" d={SPARK_SMALL} />
    </svg>
  );
}

function aboutSentence({ model, source, note }: AiProvenance): ReactNode {
  if (note) return note;
  return (
    <>
      Written on your server
      {model ? (
        <>
          {' by '}
          <b>{model}</b>
        </>
      ) : null}
      {source ? <> from {source}</> : null}. It can be wrong.
    </>
  );
}

export interface AiSheetProps extends AiProvenance {
  /** The element it opens from (the spark and label). */
  anchor: Element;
  /** The mark's label, the sheet's heading. */
  label: string;
  onClose: () => void;
  /** Where the focus goes when it closes; usually the anchor. */
  returnFocus?: HTMLElement | null;
  id?: string;
}

/**
 * The provenance sheet: "Written on your server by {model} from {source}. It can be wrong." and the app's actions.
 * A popover under the mark on a desktop, a sheet from the bottom below 768 px (FloatingSurface). The focus moves to the
 * first action (or the sheet) and comes back to the mark on Escape, on an action, and when the focus leaves it.
 */
export function AiSheet({ anchor, label, onClose, returnFocus = null, id, ...provenance }: AiSheetProps) {
  const body = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const actions = provenance.actions ?? [];

  useEffect(() => {
    const first = body.current?.querySelector<HTMLElement>('.fr-ai-action');
    (first ?? body.current)?.focus({ preventScroll: true });
  }, []);

  const close = useCallback(() => {
    onClose();
    returnFocus?.focus({ preventScroll: true });
  }, [onClose, returnFocus]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (!next || e.currentTarget.contains(next) || anchor.contains(next)) return;
    onClose();
  };

  // React passes the portalled sheet's events up the React tree, to the row around the mark: stop them here.
  return (
    <span style={CONTENTS} onClick={stop}>
      <FloatingSurface anchor={anchor} onClose={onClose} label={`About this text: ${aiName(label)}`} role="dialog" id={id} className="fr-ai-sheet" returnFocus={returnFocus}>
        <div ref={body} className="fr-ai-about" tabIndex={-1} onBlur={onBlur} aria-labelledby={headingId} data-ai-sheet="">
          <p className="fr-ai-about-head" id={headingId}>
            <AiSpark size={15} />
            {label}
          </p>
          <p className="fr-ai-about-note">{aboutSentence(provenance)}</p>
          {actions.length > 0 ? (
            <div className="fr-ai-about-actions" role="group" aria-label="Actions">
              {actions.map((a) =>
                a.href ? (
                  <a key={a.label} className="fr-ai-action" href={a.href} onClick={() => { onClose(); a.onSelect?.(); }}>
                    {a.icon}
                    {a.label}
                  </a>
                ) : (
                  <button key={a.label} type="button" className="fr-ai-action" onClick={() => { close(); a.onSelect?.(); }}>
                    {a.icon}
                    {a.label}
                  </button>
                ),
              )}
            </div>
          ) : null}
        </div>
      </FloatingSurface>
    </span>
  );
}

const CONTENTS: CSSProperties = { display: 'contents' };

function stop(e: ReactMouseEvent) {
  e.stopPropagation();
}

interface MarkProps extends AiProvenance {
  label: string;
  /** False where the row around the mark is already a link or button: the mark is then plain text, no sheet. */
  about: boolean;
  sparkSize: number;
}

/** The spark and the label: a button that opens the sheet, or plain text with "written by AI" for screen readers. */
function AiMarkLabel({ label, about, sparkSize, ...provenance }: MarkProps) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const sheetId = useId();
  const close = useCallback(() => setOpen(false), []);

  if (!about) {
    return (
      <span className="fr-ai-mark">
        <AiSpark size={sparkSize} />
        {label}
        {SAYS_AI.test(label) ? null : <span className="fr-ai-sr">, written by AI</span>}
        <span className="fr-ai-sr">: </span>
      </span>
    );
  }
  return (
    <>
      <button
        ref={setButton}
        type="button"
        className="fr-ai-mark"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? sheetId : undefined}
        aria-label={`${aiName(label)}. About this text`}
        title="About this text"
        onClick={(e) => {
          // The row around the mark (a list row that opens the item) must not take this click.
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        data-ai-mark=""
      >
        <AiSpark size={sparkSize} />
        {label}
      </button>
      {open && button ? <AiSheet {...provenance} id={sheetId} anchor={button} label={label} onClose={close} returnFocus={button} /> : null}
    </>
  );
}

export interface AiBlockProps extends AiProvenance {
  /** The short label ("AI summary", "In short, by AI", "Gist by AI", "Looks like"). */
  label: string;
  children?: ReactNode;
  /** `loading` only where the person asked for it (on demand); background work shows nothing until it is ready. */
  state?: 'ready' | 'loading';
  /** The quiet words while loading (default "Writing…"). */
  loadingText?: ReactNode;
  /** Small icon buttons at the end of the label row (with tooltips), e.g. hide or regenerate. */
  tools?: ReactNode;
  /** Under the text: suggestions to take (`AiChip`). */
  footer?: ReactNode;
  /** The spark and label open the sheet (default true). */
  about?: boolean;
  className?: string;
  id?: string;
  testId?: string;
}

/**
 * A block of machine text: the tint, the label row with the spark (opening the sheet), the text in the sans, then the
 * footer. Fades in when it mounts (not with reduced motion or e-ink). `role="note"` named "{label}, written by AI".
 */
export function AiBlock({ label, children, state = 'ready', loadingText = 'Writing…', tools, footer, about = true, className, id, testId, ...provenance }: AiBlockProps) {
  const loading = state === 'loading';
  return (
    <div
      role="note"
      aria-label={aiName(label)}
      aria-busy={loading || undefined}
      className={`fr-ai${className ? ` ${className}` : ''}`}
      id={id}
      data-testid={testId}
      data-ai=""
    >
      <div className="fr-ai-head">
        <AiMarkLabel label={label} about={about} sparkSize={14} {...provenance} />
        {tools ? <div className="fr-ai-tools">{tools}</div> : null}
      </div>
      {loading ? (
        <p className="fr-ai-loading" role="status">
          <AiSpark size={13} />
          {loadingText}
        </p>
      ) : (
        <div className="fr-ai-body">{children}</div>
      )}
      {footer && !loading ? <div className="fr-ai-footer">{footer}</div> : null}
    </div>
  );
}

export interface AiInlineProps extends AiProvenance {
  /** The short label before the text (default "AI"). */
  label?: string;
  children: ReactNode;
  /** Clamp to this many lines (no clamp when unset). */
  lines?: number;
  /** The spark and label open the sheet (default true). Pass false inside a row that is itself a link. */
  about?: boolean;
  as?: 'p' | 'div' | 'span';
  className?: string;
  testId?: string;
}

/** The compact mark for list rows: a one or two line dek under a headline, spark and label first, on the tint. */
export function AiInline({ label = 'AI', children, lines, about = true, as: Tag = 'p', className, testId, ...provenance }: AiInlineProps) {
  return (
    <Tag
      className={`fr-ai-inline${className ? ` ${className}` : ''}`}
      data-lines={lines ? String(lines) : undefined}
      style={lines ? ({ '--fr-ai-lines': lines } as CSSProperties) : undefined}
      data-testid={testId}
      data-ai=""
    >
      <AiMarkLabel label={label} about={about} sparkSize={12} {...provenance} />
      {children}
    </Tag>
  );
}

export interface AiChipProps {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}

/** A suggestion to take ("Rename to …", "Add to calendar"): paper on the tint, the spark in front. Once taken, the
 * result is the person's and shows no mark (at most a `ProvenanceLine`). */
export function AiChip({ children, onClick, disabled, title }: AiChipProps) {
  return (
    <button type="button" className="fr-ai-chip" onClick={onClick} disabled={disabled} title={title} data-ai-chip="">
      <AiSpark size={13} />
      <span>{children}</span>
      <span className="fr-ai-sr">, suggested by AI</span>
    </button>
  );
}

export interface AiCiteProps {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  /** The full name of the source: a tooltip, and part of the accessible name after the pill's own words. */
  title?: string;
}

/** The pill's accessible name starts with its visible words (WCAG 2.5.3): "NOS: Rail strike", never just the title. */
function citeName(children: ReactNode, title?: string): string | undefined {
  if (!title || (typeof children !== 'string' && typeof children !== 'number')) return undefined;
  const text = String(children).trim();
  return title.toLowerCase().startsWith(text.toLowerCase()) ? title : `${text}: ${title}`;
}

/** A cited source inside machine text: a small paper pill that opens what the sentence came from. */
export function AiCite({ children, href, onClick, title }: AiCiteProps) {
  if (href) {
    return (
      <a className="fr-ai-cite" href={href} onClick={onClick} title={title} aria-label={citeName(children, title)}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className="fr-ai-cite" onClick={onClick} title={title} aria-label={citeName(children, title)}>
      {children}
    </button>
  );
}

export interface ProvenanceLineProps {
  /** "From a mail from De Rozenhoek school". */
  children: ReactNode;
  /** A small glyph before the words (default: the line set's corner arrow). */
  icon?: ReactNode;
  /** Make the words a link to the source. */
  href?: string;
  /** Make the words a button that opens the source. */
  onOpen?: () => void;
  className?: string;
  testId?: string;
}

/** Where a taken suggestion came from: plain, no spark, no tint, because it is the person's now. */
export function ProvenanceLine({ children, icon, href, onOpen, className, testId }: ProvenanceLineProps) {
  const words = href ? (
    <a className="fr-provenance-link" href={href} onClick={onOpen}>
      {children}
    </a>
  ) : onOpen ? (
    <button type="button" className="fr-provenance-link" onClick={onOpen}>
      {children}
    </button>
  ) : (
    children
  );
  return (
    <p className={`fr-provenance${className ? ` ${className}` : ''}`} data-testid={testId} data-provenance="">
      {icon ?? <LineIcon name="subitem" size={14} inherit />}
      <span className="fr-provenance-text">{words}</span>
    </p>
  );
}
