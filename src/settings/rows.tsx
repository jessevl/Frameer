/**
 * @file rows.tsx
 * @description The kit's rows for each kind of setting, so the same kind looks and works the same in every app: on or off (`SwitchRow`), two to five choices (`SegmentedRow`), a longer list (`SelectRow`), one of a few choices that each need a line (`ChoiceRows`, a radio group of rows), a number in a small range (`StepperRow`) or on a scale (`SliderRow`), typed text with Save (`TextRow`) and a state in words (`StatusRow`). Choices save as they are made; only typed text has a Save button, and typed text not saved asks before the page is left (the app's `useUnsaved`).
 * Used by: the suite apps' Settings pages.
 */
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { LineIcon, type LineName } from '@frameer/icons/LineIcon';
import Select, { type SelectOption } from '@frameer/components/ui/Select';
import { Segmented, type SegmentedOption } from '@frameer/components/ui/Segmented';
import { StatusWord, type StatusTone } from '@frameer/components/ui/StatusWord';
import { FIELD, ROW_BUTTON, SAVE_BUTTON, noUnsavedText, type UnsavedTextHook } from './classes';
import { IconTile, Row, Switch } from './kit';

interface BaseRowProps {
  line?: LineName;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
  testId?: string;
}

/** A setting that is on or off: the switch saves as it flips. */
export function SwitchRow({ on, onChange, ...row }: BaseRowProps & { on: boolean; onChange: (on: boolean) => void }) {
  return <Row line={row.line} label={row.label} hint={row.hint} testId={row.testId} control={<Switch on={on} onChange={onChange} label={row.label} disabled={row.disabled} />} />;
}

/** Two to five exclusive choices, as one pill; under the name on a phone. */
export function SegmentedRow<T extends string>({ options, value, onChange, iconOnly, ...row }: BaseRowProps & { options: ReadonlyArray<SegmentedOption<T>>; value: T; onChange: (value: T) => void; iconOnly?: boolean }) {
  return (
    <Row
      line={row.line}
      label={row.label}
      hint={row.hint}
      testId={row.testId}
      stack
      control={<Segmented label={row.label} options={options} value={value} onChange={onChange} iconOnly={iconOnly} disabled={row.disabled} className="max-sm:w-full" />}
    />
  );
}

/** One of a longer list (a role, a language): Frameer's select on the right. */
export function SelectRow({ options, value, onChange, placeholder, ...row }: BaseRowProps & { options: SelectOption[]; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <Row
      line={row.line}
      label={row.label}
      hint={row.hint}
      testId={row.testId}
      control={<Select aria-label={row.label} value={value} onChange={onChange} options={options} placeholder={placeholder} size="sm" disabled={row.disabled} />}
    />
  );
}

export interface Choice<T extends string> {
  id: T;
  label: string;
  /** One short line under the name. */
  hint?: string;
  line?: LineName;
}

/** One of a few choices that each need a line to tell them apart: a radio group of rows on one card, the chosen one ticked. The arrow keys move the choice. */
export function ChoiceRows<T extends string>({ label, choices, value, onChange, disabled, testId }: { label: string; choices: ReadonlyArray<Choice<T>>; value: T; onChange: (value: T) => void; disabled?: boolean; testId?: string }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className="divide-y divide-[var(--line)]">
      {choices.map((choice) => {
        const on = choice.id === value;
        return (
          <label key={choice.id} className={`flex min-h-[52px] items-center gap-3 px-3.5 py-2 max-sm:px-3 ${disabled ? 'opacity-60' : 'cursor-pointer hover:bg-[var(--hover)]'} first:rounded-t-2xl last:rounded-b-2xl has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-[var(--focus-ring)]`}>
            <input type="radio" name={name} className="sr-only" checked={on} disabled={disabled} onChange={() => onChange(choice.id)} />
            {choice.line ? <IconTile line={choice.line} /> : null}
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] text-[var(--ink)]">{choice.label}</span>
              {choice.hint ? <span className="block text-[12.5px] text-[var(--ink-2)]">{choice.hint}</span> : null}
            </span>
            <span aria-hidden="true" className={`flex h-5 w-5 flex-none items-center justify-center rounded-full ${on ? 'bg-[var(--coral)] text-[var(--color-button-primary-text)]' : 'shadow-[inset_0_0_0_1.5px_var(--line-2)]'}`}>
              {on ? <LineIcon name="check" size={14} inherit /> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** The typed middle of a stepper: a whole number saves as soon as it is in range; leaving the field puts back the saved one. */
function StepperField({ value, min, max, label, disabled, onChange }: { value: number; min: number; max: number; label: string; disabled?: boolean; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      max={max}
      step={1}
      disabled={disabled}
      value={typed ?? String(value)}
      onChange={(event) => {
        setTyped(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value !== '' && Number.isInteger(next) && next >= min && next <= max) onChange(next);
      }}
      onBlur={() => setTyped(null)}
      className="h-8 w-12 rounded-[8px] bg-transparent text-center text-[13.5px] tabular-nums text-[var(--ink)] outline-none [appearance:textfield] hover:bg-[var(--hover)] focus-visible:shadow-[0_0_0_2px_var(--focus-ring)] max-sm:h-11 max-sm:text-base [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

/** A whole number in a small range (minutes, a count): − and + either side of the value, which can be typed too; it saves as it changes. */
export function StepperRow({ value, min, max, step = 1, unit, onChange, ...row }: BaseRowProps & { value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  const button = 'flex h-8 w-8 flex-none items-center justify-center rounded-full text-[var(--ink)] shadow-[0_0_0_1px_var(--line-2)] outline-none hover:bg-[var(--hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-40 max-sm:h-11 max-sm:w-11';
  return (
    <Row
      line={row.line}
      label={row.label}
      hint={row.hint}
      testId={row.testId}
      control={
        <span role="group" aria-label={row.label} className="flex flex-none items-center gap-2">
          <button type="button" aria-label={`Less ${row.label.toLowerCase()}`} disabled={row.disabled || value <= min} onClick={() => set(value - step)} className={button}>
            <LineIcon name="minus" size={16} inherit />
          </button>
          <StepperField value={value} min={min} max={max} label={row.label} disabled={row.disabled} onChange={set} />
          {unit ? <span className="-ml-1 text-[13px] text-[var(--ink-2)]">{unit}</span> : null}
          <button type="button" aria-label={`More ${row.label.toLowerCase()}`} disabled={row.disabled || value >= max} onClick={() => set(value + step)} className={button}>
            <LineIcon name="plus" size={16} inherit />
          </button>
        </span>
      }
    />
  );
}

/** A value on a scale: the value in words on the right, the slider under the name on a phone. */
export function SliderRow({ value, min, max, step = 1, format, onChange, ...row }: BaseRowProps & { value: number; min: number; max: number; step?: number; format?: (value: number) => string; onChange: (value: number) => void }) {
  const words = format ? format(value) : String(value);
  return (
    <Row
      line={row.line}
      label={row.label}
      hint={row.hint}
      value={words}
      testId={row.testId}
      stack
      control={
        <input
          type="range"
          aria-label={row.label}
          aria-valuetext={words}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={row.disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-11 w-40 cursor-pointer accent-[var(--coral)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50 max-sm:w-full"
        />
      }
    />
  );
}

export interface TextRowProps extends BaseRowProps {
  /** What is saved now; the row shows it (or `display`) and the field starts with it. */
  value: string;
  /** The row's value when it should read differently from the text ("Not set"). */
  display?: string;
  /** Saves the trimmed text; a thrown error keeps the row open and says why under the field. */
  onSave: (text: string) => Promise<void> | void;
  /** The field's label when it differs from the row's. */
  fieldLabel?: string;
  placeholder?: string;
  type?: 'text' | 'email' | 'url' | 'password';
  autoComplete?: string;
  maxLength?: number;
  /** Says what is wrong with the text before it is saved (null when it may be saved). */
  validate?: (text: string) => string | null;
  /** The app's unsaved-text hook (createUnsavedText) and the field's key for it. */
  useUnsaved?: UnsavedTextHook;
  dirtyKey?: string;
  saveLabel?: string;
  /** May be saved empty (turning a setting off). */
  allowEmpty?: boolean;
}

/** Typed text: the row shows what is saved and opens in place to a field with Save; Enter saves, the row closes when it is saved. */
export function TextRow({ value, display, onSave, fieldLabel, placeholder, type = 'text', autoComplete, maxLength, validate, useUnsaved = noUnsavedText, dirtyKey, saveLabel = 'Save', allowEmpty = false, ...row }: TextRowProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const trimmed = text.trim();
  const changed = trimmed !== value;
  useUnsaved(dirtyKey ?? `text-${row.label}`, open && changed);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed || busy || (!allowEmpty && trimmed === '')) return;
    const wrong = validate?.(trimmed) ?? null;
    if (wrong) return setProblem(wrong);
    setBusy(true);
    setProblem(null);
    try {
      await onSave(trimmed);
      setOpen(false);
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : 'That was not saved.');
    } finally {
      setBusy(false);
    }
  };
  const openChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setText(value);
      setProblem(null);
    }
  };
  const shown = display ?? (type === 'password' ? (value ? '••••••' : 'Not set') : value || 'Not set');
  return (
    <Row line={row.line} label={row.label} hint={row.hint} value={shown} open={open} onOpenChange={openChange} testId={row.testId}>
      <form className="space-y-2" onSubmit={(event) => void submit(event)}>
        <label htmlFor={id} className="block text-[12.5px] font-medium text-[var(--ink-2)]">
          {fieldLabel ?? row.label}
        </label>
        <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
          <input
            id={id}
            type={type}
            value={text}
            placeholder={placeholder}
            autoComplete={autoComplete}
            maxLength={maxLength}
            disabled={row.disabled || busy}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            onChange={(event) => setText(event.target.value)}
            className={FIELD}
          />
          <button type="submit" disabled={row.disabled || busy || !changed || (!allowEmpty && trimmed === '')} className={SAVE_BUTTON}>
            {busy ? 'Saving…' : saveLabel}
          </button>
        </div>
        {problem ? (
          <p id={`${id}-problem`} role="alert" className="text-[12.5px] text-[var(--hue-red-ink)]">
            {problem}
          </p>
        ) : null}
      </form>
    </Row>
  );
}

/** A state in words with its dot (Connected, Built in, Not reachable), and an optional quiet button (Test, Retry); a list of such rows names each button by its row (`actionName`). */
export function StatusRow({ tone, status, action, actionName, onAction, actionBusy, ...row }: BaseRowProps & { tone: StatusTone; status: string; action?: string; /** The button's name when rows repeat it ("Restart Docker" for "Restart"); it starts with the button's words. */ actionName?: string; onAction?: () => void; actionBusy?: boolean }) {
  return (
    <Row
      line={row.line}
      label={row.label}
      hint={row.hint}
      testId={row.testId}
      control={
        <span className="flex flex-none items-center gap-3">
          <span className="text-[13px] text-[var(--ink-2)]">
            <StatusWord tone={tone}>{status}</StatusWord>
          </span>
          {action && onAction ? (
            <button type="button" className={ROW_BUTTON} aria-label={actionName} disabled={row.disabled || actionBusy} onClick={onAction}>
              {action}
            </button>
          ) : null}
        </span>
      }
    />
  );
}
