/**
 * @file AiStreamingText.tsx
 * @description Machine text as it streams in from Compass: each new piece fades in gently where it lands, with no caret,
 * cursor or shimmer. With reduced motion or in e-ink (`theme-eink` on <html>) the text simply appears. Use it only for
 * text the person asked for (on demand); background results are shown whole when they are ready.
 * `useCalmMotion` is the switch: true under `prefers-reduced-motion: reduce` or the e-ink theme.
 * Used by: AiBlock's children where the app streams a summary (Lighthouse "Summarise", Harbour "Gist").
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REDUCE = '(prefers-reduced-motion: reduce)';

/** A piece is plain text again this long after it landed (its fade, `--dur-gentle`, is 320 ms). */
const FADE_MS = 360;

function calmNow(): boolean {
  if (typeof window === 'undefined') return true;
  return Boolean(window.matchMedia?.(REDUCE)?.matches) || document.documentElement.classList.contains('theme-eink');
}

function subscribe(notify: () => void): () => void {
  const mq = window.matchMedia?.(REDUCE);
  mq?.addEventListener?.('change', notify);
  const watch = typeof MutationObserver === 'undefined' ? null : new MutationObserver(notify);
  watch?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => {
    mq?.removeEventListener?.('change', notify);
    watch?.disconnect();
  };
}

/** True when motion is off: the person asked for reduced motion, or the app is in its e-ink theme. */
export function useCalmMotion(): boolean {
  return useSyncExternalStore(subscribe, calmNow, () => true);
}

export interface AiStreamingTextProps {
  /** The text so far; each update that extends it adds a piece that fades in. Text that does not extend the last
   * (a new answer) shows at once. */
  text: string;
  /** The stream ended: the text is no longer busy. */
  done?: boolean;
  as?: 'span' | 'p' | 'div';
  className?: string;
}

interface Seen {
  text: string;
  /** Where each piece that is still fading starts, in order. */
  starts: number[];
  /** Everything before this has finished fading and renders as plain text. */
  settled: number;
}

export function AiStreamingText({ text, done = false, as: Tag = 'span', className }: AiStreamingTextProps) {
  const calm = useCalmMotion();
  const [seen, setSeen] = useState<Seen>({ text: '', starts: [], settled: 0 });

  // Derived state: a longer text adds a piece at the old end; any other change shows the new text whole.
  if (seen.text !== text) {
    const grows = text.startsWith(seen.text) && !calm;
    setSeen(grows ? { text, starts: [...seen.starts, seen.text.length], settled: seen.settled } : { text, starts: [], settled: text.length });
  }

  // When each piece landed; a piece older than its fade joins the plain text before it, so a long answer does not
  // keep a span per piece.
  const born = useRef(new Map<number, number>());
  useEffect(() => {
    const map = born.current;
    for (const key of [...map.keys()]) if (!seen.starts.includes(key)) map.delete(key);
    if (calm || seen.starts.length === 0) return;
    const now = Date.now();
    for (const start of seen.starts) if (!map.has(start)) map.set(start, now);
    const first = seen.starts[0];
    const wait = Math.max(0, (first === undefined ? now : (map.get(first) ?? now)) + FADE_MS - now);
    const timer = window.setTimeout(() => {
      const cutoff = Date.now() - FADE_MS;
      setSeen((s) => {
        let n = 0;
        for (const start of s.starts) {
          if ((map.get(start) ?? Infinity) > cutoff) break;
          n++;
        }
        if (n === 0) return s;
        return { ...s, starts: s.starts.slice(n), settled: Math.max(s.settled, s.starts[n] ?? s.text.length) };
      });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [seen.starts, calm]);

  const shown = seen.text === text ? seen : { text, starts: [], settled: text.length };
  const plain = calm || shown.starts.length === 0;

  return (
    <Tag className={`fr-ai-stream${className ? ` ${className}` : ''}`} aria-busy={!done || undefined} data-streaming={done ? undefined : ''}>
      {plain ? (
        text
      ) : (
        <>
          {text.slice(0, shown.settled)}
          {shown.starts.map((start, i) => (
            <span key={start} className="fr-ai-fresh">
              {text.slice(Math.max(start, shown.settled), shown.starts[i + 1] ?? text.length)}
            </span>
          ))}
        </>
      )}
    </Tag>
  );
}
