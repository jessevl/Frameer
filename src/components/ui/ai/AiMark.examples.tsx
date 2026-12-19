/**
 * @file AiMark.examples.tsx
 * @description The AI mark in the places the suite will use it, with realistic text: a Lighthouse list row with a
 * dek, a story's three-point summary under its serif text, Today's "In short" with cited stories, a Harbour thread gist
 * streamed on demand, a translation being written, a Drift file's "Looks like" with suggestions to take, and an event
 * taken from a mail that keeps only a provenance line.
 * Used by: scripts/ai-mark-shots.ts (a page in Chromium, light, dark and e-ink, desktop and phone). Not exported.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { LineIcon } from '@frameer/icons/LineIcon';
import IconButton from '../IconButton';
import { AiBlock, AiChip, AiCite, AiInline, ProvenanceLine, type AiAction } from './AiMark';
import { AiStreamingText } from './AiStreamingText';

const MODEL = 'Qwen3.5 4B';

const hide: AiAction = { label: 'Hide AI summaries', icon: <LineIcon name="hidden" size={16} inherit />, onSelect: () => undefined };

function Example({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ex-card" aria-label={title}>
      <h2 className="ex-title">{title}</h2>
      {children}
    </section>
  );
}

function StoryRow({ title, meta, dek, read }: { title: string; meta: string; dek: string; read?: boolean }) {
  return (
    <a className="ex-row" href="#story" data-read={read ? '' : undefined}>
      <span className="ex-thumb" aria-hidden="true" />
      <span className="ex-row-text">
        <span className="ex-meta">{meta}</span>
        <span className="ex-headline">{title}</span>
        <AiInline label="Gist" about={false} lines={2} as="span">
          {dek}
        </AiInline>
      </span>
    </a>
  );
}

const GIST =
  'Sanne moved the kick-off to Thursday 10:00 because the venue is booked on Wednesday. Tim still needs the budget figures before then; you are asked to bring the signed quote.';

/** Streams the gist a word at a time after a short wait, the way Compass answers an on-demand "Gist". */
function useStream(text: string, start: boolean) {
  const [shown, setShown] = useState('');
  const [phase, setPhase] = useState<'idle' | 'loading' | 'streaming' | 'done'>(start ? 'loading' : 'idle');
  useEffect(() => {
    if (!start) return;
    const words = text.split(/(?<= )/);
    let i = 0;
    let tick: number | undefined;
    const wait = window.setTimeout(() => {
      setPhase('streaming');
      tick = window.setInterval(() => {
        i += 2;
        setShown(words.slice(0, i).join(''));
        if (i >= words.length) {
          window.clearInterval(tick);
          setPhase('done');
        }
      }, 45);
    }, 700);
    return () => {
      window.clearTimeout(wait);
      window.clearInterval(tick);
    };
  }, [text, start]);
  return { shown, phase };
}

export function AiMarkExamples({ stream = true }: { stream?: boolean }) {
  const gist = useStream(GIST, stream);
  const [renamed, setRenamed] = useState(false);

  return (
    <div className="ex-grid">
      <Example title="Lighthouse · a list row with a dek">
        <StoryRow
          meta="NOS · 08:12"
          title="Rail strike moves to Thursday morning"
          dek="Trains stop between 4:00 and 10:00 in the Randstad; buses and metros run as usual."
        />
        <StoryRow
          meta="Tweakers · 07:40"
          title="Fairphone 6 gets eight years of updates"
          dek="The repairable phone keeps its price and adds a second year of warranty."
          read
        />
      </Example>

      <Example title="Lighthouse · a story's summary">
        <article className="ex-story">
          <h3 className="ex-story-title">The quiet return of the night train</h3>
          <p className="ex-serif">
            When the sleeper to Vienna left Amsterdam Centraal last Sunday, every couchette was taken. Five years after the
            route came back, the operators say demand has outgrown the rolling stock.
          </p>
          <AiBlock
            label="AI summary"
            model={MODEL}
            source="this story"
            actions={[{ label: 'Read the story', icon: <LineIcon name="book" size={16} inherit /> }, hide]}
            tools={
              <IconButton variant="ghost" size="sm" title="Hide AI summaries" aria-label="Hide AI summaries">
                <LineIcon name="hidden" size={16} inherit />
              </IconButton>
            }
          >
            <ul>
              <li>Night trains from Amsterdam sell out weeks ahead.</li>
              <li>New carriages arrive in 2028; until then, no extra departures.</li>
              <li>Prices rise about 12% next year to cover track fees.</li>
            </ul>
          </AiBlock>
        </article>
      </Example>

      <Example title="Lighthouse · Today, in short">
        <AiBlock label="In short, by AI" model={MODEL} source="the 14 stories you follow today" actions={[{ label: 'Show the stories', icon: <LineIcon name="list" size={16} inherit /> }, hide]}>
          <p>
            A rail strike stops trains on Thursday morning <AiCite href="#nos" title="NOS: Rail strike moves to Thursday morning">NOS</AiCite>.
            Night trains keep selling out, and fares rise next year <AiCite href="#nrc" title="NRC: The quiet return of the night train">NRC</AiCite>.
            Fairphone promises eight years of updates <AiCite href="#tw" title="Tweakers: Fairphone 6 gets eight years of updates">Tweakers</AiCite>.
          </p>
        </AiBlock>
      </Example>

      <Example title="Harbour · a thread's gist, on demand">
        <div className="ex-thread">
          <span className="ex-meta">6 mails · Sanne, Tim, you</span>
          <span className="ex-headline">Re: Kick-off planning</span>
        </div>
        <AiBlock
          label="Gist by AI"
          model={MODEL}
          source="the 6 mails in this thread"
          state={gist.phase === 'loading' ? 'loading' : 'ready'}
          actions={[{ label: 'Show the mails', icon: <LineIcon name="mail" size={16} inherit /> }, { label: 'Hide gists', icon: <LineIcon name="hidden" size={16} inherit /> }]}
        >
          <p data-gist-done={gist.phase === 'done' || !stream ? '' : undefined}>
            <AiStreamingText text={stream ? gist.shown : GIST} done={gist.phase === 'done' || !stream} />
          </p>
        </AiBlock>
        <AiBlock label="Translated by AI" model={MODEL} source="the original in German" state="loading" loadingText="Translating…" />
      </Example>

      <Example title="Drift · what a file looks like">
        <div className="ex-file">
          <span className="ex-file-icon" aria-hidden="true">
            <LineIcon name="file" size={22} />
          </span>
          <span className="ex-row-text">
            <span className="ex-headline">{renamed ? 'Vattenfall bill 2026-11.pdf' : 'scan_0042.pdf'}</span>
            <span className="ex-meta">PDF · 212 KB · Downloads</span>
          </span>
        </div>
        {renamed ? (
          <ProvenanceLine>Name suggested from the file's text</ProvenanceLine>
        ) : (
          <AiBlock
            label="Looks like"
            model={MODEL}
            source="the file's text"
            actions={[{ label: 'Stop suggesting names', icon: <LineIcon name="hidden" size={16} inherit /> }]}
            footer={
              <>
                <AiChip onClick={() => setRenamed(true)}>Rename to Vattenfall bill 2026-11.pdf</AiChip>
                <AiChip>Move to Bills</AiChip>
              </>
            }
          >
            <p>An energy bill from Vattenfall for November 2026: € 84.20, paid by direct debit on 28 November.</p>
          </AiBlock>
        )}
      </Example>

      <Example title="Harbour · an event taken from a mail">
        <div className="ex-event">
          <span className="ex-date" aria-hidden="true">
            <b>18</b>Dec
          </span>
          <span className="ex-row-text">
            <span className="ex-headline">Parents' evening, group 5</span>
            <span className="ex-meta">Thursday 19:00 to 20:30 · De Rozenhoek</span>
            <ProvenanceLine onOpen={() => undefined}>From a mail from De Rozenhoek school</ProvenanceLine>
          </span>
        </div>
      </Example>
    </div>
  );
}
