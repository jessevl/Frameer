/**
 * @file AiMark.test.tsx
 * @description The AI mark: the three signs together (spark, tint class, label), the accessible names, the provenance
 * sheet (opening, words, actions, Escape and focus), the phone sheet, the inline form inside a link row, streaming text
 * (pieces fade in, and appear at once with reduced motion or e-ink), the provenance line without a spark, and the
 * stylesheet rules app builders rely on (sans type, fill not edge, e-ink outline, no motion).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../../test/axe';
import { AiBlock, AiChip, AiCite, AiInline, AiSpark, ProvenanceLine, aiName } from './AiMark';
import { AiStreamingText } from './AiStreamingText';

const css = readFileSync(resolve(__dirname, '../../../styles/ai.css'), 'utf8');
const tokens = readFileSync(resolve(__dirname, '../../../styles/tokens.css'), 'utf8');

function phoneWidth(on: boolean, reduce = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: (on && query.includes('max-width: 767px')) || (reduce && query.includes('reduce')),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  phoneWidth(false);
  document.documentElement.classList.remove('theme-eink');
});

describe('aiName', () => {
  it('adds "written by AI" only when the label does not say AI', () => {
    expect(aiName('AI summary')).toBe('AI summary');
    expect(aiName('Looks like')).toBe('Looks like, written by AI');
  });
});

describe('AiBlock', () => {
  const actions = [
    { label: 'Read the story', onSelect: vi.fn() },
    { label: 'Hide AI summaries', onSelect: vi.fn() },
  ];

  it('shows the spark, the tint and the label together, as a note named as AI-written', async () => {
    render(
      <AiBlock label="Looks like" model="Qwen3.5 4B" source="the file's text">
        <p>An energy bill from Vattenfall.</p>
      </AiBlock>,
    );
    const note = screen.getByRole('note', { name: 'Looks like, written by AI' });
    expect(note).toHaveClass('fr-ai');
    expect(note.querySelector('[data-ai-spark]')).not.toBeNull();
    expect(note).toHaveTextContent('Looks like');
    expect(note).toHaveTextContent('An energy bill from Vattenfall.');
    expect(await axeViolations()).toEqual([]);
  });

  it('opens the sheet from the label: who wrote it, from what, that it can be wrong, and the actions', async () => {
    render(
      <AiBlock label="AI summary" model="Qwen3.5 4B" source="this story" actions={actions}>
        <p>Three points.</p>
      </AiBlock>,
    );
    const mark = screen.getByRole('button', { name: /AI summary\. About this text/ });
    expect(mark).toHaveAttribute('aria-haspopup', 'dialog');
    expect(mark).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(mark);
    const sheet = screen.getByRole('dialog', { name: 'About this text: AI summary' });
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    expect(sheet).toHaveTextContent('Written on your server by Qwen3.5 4B from this story. It can be wrong.');
    // The focus moves to the first action.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Read the story' }));
    expect(await axeViolations()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Hide AI summaries' }));
    expect(actions[1].onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it('closes on Escape and gives the focus back to the mark', () => {
    render(<AiBlock label="Gist by AI" model="Qwen3.5 4B">x</AiBlock>);
    const mark = screen.getByRole('button', { name: /Gist by AI/ });
    mark.focus();
    fireEvent.click(mark);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it('opens as a sheet from the bottom on a phone', () => {
    phoneWidth(true);
    render(<AiBlock label="AI summary" model="Qwen3.5 4B" source="this story">x</AiBlock>);
    fireEvent.click(screen.getByRole('button', { name: /AI summary/ }));
    const sheet = screen.getByRole('dialog');
    expect(sheet.className).toMatch(/bottom-0/);
    expect(sheet.className).not.toMatch(/fr-ai-sheet/);
  });

  it('closes on a tap on the phone scrim and gives the focus back to the mark, as Escape does', () => {
    phoneWidth(true);
    render(<AiBlock label="AI summary" model="Qwen3.5 4B">x</AiBlock>);
    const mark = screen.getByRole('button', { name: /AI summary/ });
    mark.focus();
    fireEvent.click(mark);
    const scrim = screen.getByRole('dialog').previousElementSibling as HTMLElement;
    expect(fireEvent.mouseDown(scrim)).toBe(false); // the press does not move the focus to the page
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(scrim);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it('says only what it knows about the source', () => {
    render(<AiBlock label="AI summary" model="Qwen3.5 4B">x</AiBlock>);
    fireEvent.click(screen.getByRole('button', { name: /AI summary/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/^AI summaryWritten on your server by Qwen3.5 4B\. It can be wrong\.$/);
  });

  it('shows a quiet status while loading on demand, and no text or footer yet', () => {
    render(
      <AiBlock label="AI summary" state="loading" footer={<AiChip>Rename</AiChip>}>
        <p>not yet</p>
      </AiBlock>,
    );
    expect(screen.getByRole('note')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Writing…');
    expect(screen.queryByText('not yet')).toBeNull();
    expect(screen.queryByRole('button', { name: /Rename/ })).toBeNull();
  });
});

describe('AiInline', () => {
  it('is plain text inside a row that is a link, still named as AI-written for screen readers', async () => {
    render(
      <a href="/story/1">
        <h3>Dutch rail strike on Thursday</h3>
        <AiInline label="Gist" about={false} lines={1}>
          Trains stop from 4 to 10 in the morning.
        </AiInline>
      </a>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('Gist, written by AI: Trains stop');
    const dek = link.querySelector('.fr-ai-inline') as HTMLElement;
    expect(dek.dataset.lines).toBe('1');
    expect(dek.querySelector('[data-ai-spark]')).not.toBeNull();
    expect(await axeViolations()).toEqual([]);
  });

  it('keeps clicks on the mark and in its sheet from the row around it', () => {
    const row = vi.fn();
    render(
      <div onClick={row}>
        <AiInline model="Qwen3.5 4B" actions={[{ label: 'Hide', onSelect: () => {} }]}>Lunch moved to Friday.</AiInline>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^AI\. About this text/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('dialog').querySelector('.fr-ai-about-note') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(row).not.toHaveBeenCalled();
  });

  it('keeps a tap on the phone scrim from the row around the mark', () => {
    phoneWidth(true);
    const row = vi.fn();
    render(
      <div onClick={row}>
        <AiInline model="Qwen3.5 4B">Lunch moved to Friday.</AiInline>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^AI\. About this text/ }));
    fireEvent.click(screen.getByRole('dialog').previousElementSibling as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row).not.toHaveBeenCalled();
  });

  it('opens the sheet from its spark when it stands alone', () => {
    render(<AiInline model="Qwen3.5 4B" source="this thread">Lunch moved to Friday.</AiInline>);
    fireEvent.click(screen.getByRole('button', { name: /^AI\. About this text/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('from this thread');
  });
});

describe('AiChip, AiCite and ProvenanceLine', () => {
  it('a chip is a suggestion by AI with the spark', () => {
    const take = vi.fn();
    render(<AiChip onClick={take}>Rename to Energy bill 2026-11.pdf</AiChip>);
    const chip = screen.getByRole('button', { name: 'Rename to Energy bill 2026-11.pdf, suggested by AI' });
    expect(chip.querySelector('[data-ai-spark]')).not.toBeNull();
    fireEvent.click(chip);
    expect(take).toHaveBeenCalledOnce();
  });

  it('a cite is named by its visible words first, then its full title (label in name)', () => {
    const { rerender } = render(<AiCite href="/s/2" title="NOS: Rail strike">NOS</AiCite>);
    expect(screen.getByRole('link', { name: 'NOS: Rail strike' })).toHaveAttribute('href', '/s/2');
    rerender(<AiCite href="/s/2" title="Rail strike on Thursday">NOS</AiCite>);
    expect(screen.getByRole('link', { name: 'NOS: Rail strike on Thursday' })).toHaveAttribute('title', 'Rail strike on Thursday');
    rerender(<AiCite onClick={() => {}} title="Rail strike on Thursday"><b>2</b></AiCite>);
    expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('title', 'Rail strike on Thursday');
  });

  it('a provenance line has no spark and no tint', () => {
    const open = vi.fn();
    render(<ProvenanceLine onOpen={open}>From a mail from De Rozenhoek school</ProvenanceLine>);
    const line = document.querySelector('[data-provenance]') as HTMLElement;
    expect(line.querySelector('[data-ai-spark]')).toBeNull();
    expect(line.className).not.toMatch(/fr-ai/);
    fireEvent.click(screen.getByRole('button', { name: 'From a mail from De Rozenhoek school' }));
    expect(open).toHaveBeenCalledOnce();
  });

  it('the spark is decorative unless named', () => {
    const { container } = render(<><AiSpark /><AiSpark label="Written by AI" /></>);
    const [plain, named] = Array.from(container.querySelectorAll('svg'));
    expect(plain).toHaveAttribute('aria-hidden', 'true');
    expect(named).toHaveAttribute('role', 'img');
    expect(named).toHaveAttribute('aria-label', 'Written by AI');
  });
});

describe('AiStreamingText', () => {
  it('fades in each new piece, with no caret, and settles into plain text', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<AiStreamingText text="Trains stop" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute('aria-busy', 'true');
    rerender(<AiStreamingText text="Trains stop from 4 to 10." />);
    const fresh = container.querySelectorAll('.fr-ai-fresh');
    expect(Array.from(fresh).map((n) => n.textContent)).toEqual(['Trains stop', ' from 4 to 10.']);
    expect(root.textContent).toBe('Trains stop from 4 to 10.');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    rerender(<AiStreamingText text="Trains stop from 4 to 10." done />);
    expect(container.querySelectorAll('.fr-ai-fresh')).toHaveLength(0);
    expect(root).not.toHaveAttribute('aria-busy');
    expect(root.textContent).toBe('Trains stop from 4 to 10.');
    expect(root.querySelector('[class*="caret"], [class*="cursor"]')).toBeNull();
    vi.useRealTimers();
  });

  it('shows a new answer whole instead of fading it in after the old one', () => {
    const { container, rerender } = render(<AiStreamingText text="First answer" />);
    expect(container.querySelectorAll('.fr-ai-fresh')).toHaveLength(1);
    rerender(<AiStreamingText text="Another" />);
    expect(container.querySelectorAll('.fr-ai-fresh')).toHaveLength(0);
    expect(container.textContent).toBe('Another');
  });

  it('just shows the text in e-ink', () => {
    document.documentElement.classList.add('theme-eink');
    const { container, rerender } = render(<AiStreamingText text="Trains" />);
    rerender(<AiStreamingText text="Trains stop" />);
    expect(container.querySelectorAll('.fr-ai-fresh')).toHaveLength(0);
    expect(container.textContent).toBe('Trains stop');
  });

  it('just shows the text with reduced motion', () => {
    phoneWidth(false, true);
    const { container, rerender } = render(<AiStreamingText text="Trains" />);
    rerender(<AiStreamingText text="Trains stop" />);
    expect(container.querySelectorAll('.fr-ai-fresh')).toHaveLength(0);
  });
});

describe('ai.css and the tokens', () => {
  it('defines --ai, --ai-fill and --ai-line for light and dark in the tokens, and for e-ink in ai.css', () => {
    const blocks: [string, string][] = [[tokens, ':root'], [tokens, '\\.dark'], [css, '\\.theme-eink']];
    for (const [file, sel] of blocks) {
      const block = file.match(new RegExp(`\\n${sel} \\{[^}]*--ai: [^}]*--ai-fill: [^}]*--ai-line: [^}]*\\}`));
      expect(block, sel).not.toBeNull();
    }
    // The apps' token tests allow no theme variants in tokens.css.
    expect(tokens).not.toMatch(/\.theme-eink/);
  });

  it('sets machine text in the sans and tints it with a fill, never a one-sided edge', () => {
    expect(css).toMatch(/\.fr-ai \{[^}]*font-family: var\(--font-sans\)/);
    expect(css).toMatch(/\.fr-ai \{[^}]*background: var\(--ai-fill\)/);
    expect(css).toMatch(/\.fr-ai-inline \{[^}]*font: [^;]*var\(--font-sans\)/);
    expect(css).not.toMatch(/border-(left|right|top|bottom|inline-start|inline-end)(-color)?:\s*[^;]*var\(--ai/);
  });

  it('draws a dashed outline instead of the tint in e-ink, and drops motion there and with reduced motion', () => {
    expect(css).toMatch(/\.theme-eink :is\(\.fr-ai, \.fr-ai-inline\) \{[^}]*background: var\(--paper\);[^}]*border-style: dashed/);
    expect(css).toMatch(/\.theme-eink :is\(\.fr-ai, \.fr-ai-inline, \.fr-ai-fresh, \.fr-ai-loading \.fr-ai-spark\) \{\s*animation: none/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.fr-ai,\s*\.fr-ai-inline,\s*\.fr-ai-fresh,[^}]*animation: none/);
    // The colour fades on the mark and the chips go too: e-ink drops all motion.
    expect(css).toMatch(/\.theme-eink :is\(button\.fr-ai-mark, \.fr-ai-chip\) \{\s*transition: none/);
  });
});
