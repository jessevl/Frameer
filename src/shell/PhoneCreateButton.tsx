/**
 * @file PhoneCreateButton.tsx
 * @description The coral create button in the middle of the phone's tab bar (PhoneTabBar's `create` slot): a 50 px coral disc with the white-disc plus of the desktop coral buttons, which turns to a cross while what it opens is open (`open`). An optional long press (`onLongPress`) does something else, such as adding the last thing again; the click that follows a long press's touch is swallowed. `StageCreateButton` draws it for the page on the stage: a page names its create action with `useStageCreate` ("New event", "Write a mail"), so the one button follows the page; with none named, the slot stays empty but keeps its room, so the tabs do not move.
 * Used by: Drift's and Harbour's phone tab bars.
 */
import { useEffect } from 'react';
import { LineIcon } from '@frameer/icons/LineIcon';
import { useLongPress } from '@frameer/hooks/useLongPress';
import { useStageStore, type StageCreate } from './stageStore';

export interface PhoneCreateButtonProps {
  /** The accessible name and tooltip ("Add", "New event"). */
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  /** True while the sheet or form it opened is open: the plus turns to a cross. */
  open?: boolean;
  /** True when it opens a sheet (not a page or a form in place). */
  opensDialog?: boolean;
}

const DISC = 'relative flex h-[50px] w-[50px] flex-shrink-0 items-stretch overflow-visible rounded-full';

export function PhoneCreateButton({ label, onPress, onLongPress, open = false, opensDialog = false }: PhoneCreateButtonProps) {
  const press = useLongPress({ onLongPress: () => onLongPress?.() });
  return (
    // coral-strong with the primary-button text token keeps the plus at 4.5:1 in both modes (white fails in dark).
    <div className={`${DISC} bg-[var(--coral-strong)] text-[var(--color-button-primary-text)] shadow-[var(--shadow-fab)]`} data-testid="create-fab">
      <button
        type="button"
        {...(onLongPress ? press.longPressHandlers : {})}
        onClick={() => {
          // A long press is followed by the click of its touch; that click must not press as well.
          if (onLongPress && press.consumeLongPress()) return;
          onPress();
        }}
        aria-label={label}
        title={label}
        aria-haspopup={opensDialog ? 'dialog' : undefined}
        aria-expanded={opensDialog ? open : undefined}
        className="flex h-full w-full items-center justify-center rounded-full hover:brightness-105 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {/* The white-disc plus of the desktop coral buttons: a plain plus on coral reads as a hole in the button. */}
        <LineIcon name="newon" size={28} className={`transition-transform duration-[var(--dur-base)] ${open ? 'rotate-45' : ''}`} />
      </button>
    </div>
  );
}

/** Names the create action of the page on the stage while it is mounted (and `action` is not null); the tab bar's create button runs it. */
export function useStageCreate(action: StageCreate | null): void {
  const label = action?.label;
  const run = action?.run;
  const open = action?.open;
  const opensDialog = action?.opensDialog;
  useEffect(() => {
    if (!label || !run) return;
    const mine: StageCreate = { label, run, open, opensDialog };
    useStageStore.getState().setCreate(mine);
    return () => {
      // A page that came next may have named its own already.
      if (useStageStore.getState().create === mine) useStageStore.getState().setCreate(null);
    };
  }, [label, run, open, opensDialog]);
}

/** The create button of the page on the stage, for PhoneTabBar's `create` slot; an empty slot of the same size when the page names none. */
export function StageCreateButton() {
  const create = useStageStore((s) => s.create);
  if (!create) return <div aria-hidden="true" className={DISC} data-testid="create-fab-empty" />;
  return <PhoneCreateButton label={create.label} onPress={create.run} open={create.open} opensDialog={create.opensDialog} />;
}
