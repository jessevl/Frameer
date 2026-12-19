/**
 * @file settings.test.tsx
 * @description The settings kit: a group is a named region with its heading and foot; a row opens in place (aria-expanded, a named group), is named by its own name and described by its words (WCAG 2.5.3), follows `open`, acts, leads (an outside link in a new tab) or holds a control with no chevron; the switch is a 44 px `role="switch"`; each kind of row saves as it should (switch, segmented, stepper within its range, slider, choice rows, select); a text row saves trimmed text, says why it was refused and holds the unsaved-text blocker while it is open and changed; a danger row confirms only when its fields allow; statistics say their numbers in words and a sparkline names its range; the model's search and visibility; the pane and phone lists find settings and mark the current page; and the parts pass axe.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { renderInRouter } from '../test/router';
import { AppearanceSettings, DensityCards, ThemeCards } from './appearance';
import { createUnsavedText } from './classes';
import { DangerConfirm, DangerRow, DangerZone } from './DangerZone';
import { Group, Row, Switch } from './kit';
import { searchSettings, settingsLabels, visibleGroups, type SettingEntry, type SettingsGroupDef } from './model';
import { PhoneSettingsList, SettingsNav } from './nav';
import { SettingsPageFrame } from './page';
import { ChoiceRows, SegmentedRow, SliderRow, StatusRow, StepperRow, SwitchRow, TextRow } from './rows';
import { Sparkline, StatBars, StatTile, StatTiles, StatsGroup } from './stats';

type Id = 'appearance' | 'account' | 'storage';
const GROUPS: SettingsGroupDef<Id>[] = [
  { title: 'You', sections: [{ id: 'appearance', label: 'Appearance', description: 'Theme.', line: 'palette' }, { id: 'account', label: 'Profile', description: 'You.', line: 'user' }] },
  { title: 'Workspace', sections: [{ id: 'storage', label: 'Storage', description: 'Space.', line: 'database', only: 'admins' }] },
];
const ENTRIES: SettingEntry<Id>[] = [
  { section: 'appearance', label: 'Theme', keywords: 'dark light' },
  { section: 'appearance', label: 'Density', keywords: 'compact' },
  { section: 'storage', label: 'Version history', keywords: 'dark retention' },
];
const LABELS = settingsLabels(GROUPS);
const href = (id: Id) => `/settings/${id}`;

describe('Group and Row', () => {
  it('is a region named by its title, with its foot under it', () => {
    render(
      <Group title="Adults" foot="Kids never sign in.">
        <Row label="Mila" />
      </Group>,
    );
    const group = screen.getByRole('region', { name: 'Adults' });
    expect(group).toHaveTextContent('Kids never sign in.');
  });

  it('opens in place and closes again', () => {
    render(
      <Row label="Time zone" value="Europe/Amsterdam">
        <input aria-label="Zone" />
      </Row>,
    );
    const head = screen.getByRole('button', { name: /Time zone/ });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(head);
    expect(screen.getByRole('group', { name: 'Time zone' })).toContainElement(screen.getByLabelText('Zone'));
    fireEvent.click(head);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('follows `open` and is named by its own name, described by its words', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <Row label="Mila" hint="Adult" value="In Harbour" open={false} onOpenChange={onOpenChange} name="Change Mila">
        <p>editor</p>
      </Row>,
    );
    const row = screen.getByRole('button', { name: 'Change Mila' });
    expect(row).toHaveAccessibleDescription('Adult In Harbour');
    fireEvent.click(row);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText('editor')).toBeNull();
    rerender(
      <Row label="Mila" open onOpenChange={onOpenChange} name="Change Mila">
        <p>editor</p>
      </Row>,
    );
    expect(screen.getByText('editor')).toBeInTheDocument();
  });

  it('acts, leads with a link, and opens an outside link in a new tab', async () => {
    const onClick = vi.fn();
    await renderInRouter(
      <>
        <Row label="Sign out everywhere" danger onClick={onClick} />
        <Row label="Mail accounts" href="/settings/mail" />
        <Row label="Name" href="https://box.local/account" external />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: /Mail accounts/ })).toHaveAttribute('href', '/settings/mail');
    expect(screen.getByRole('link', { name: /Name/ })).toHaveAttribute('target', '_blank');
  });

  it('holds a control without being a button itself', () => {
    render(<Row label="Back up every night" control={<Switch on={false} onChange={vi.fn()} label="Back up every night" />} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('switch')).toHaveClass('h-11');
  });
});

describe('the rows for each kind of setting', () => {
  it('switches, and not while disabled', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SwitchRow label="New mail" on={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'New mail' }));
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<SwitchRow label="New mail" on onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole('switch', { name: 'New mail' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('chooses one of a few as a segmented pill', () => {
    const onChange = vi.fn();
    render(<SegmentedRow label="Recent items" options={[{ id: '3', label: '3' }, { id: '5', label: '5' }]} value="3" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: '5' }));
    expect(onChange).toHaveBeenCalledWith('5');
  });

  it('steps a number within its range', () => {
    const onChange = vi.fn();
    const { rerender } = render(<StepperRow label="Work" value={60} min={1} max={60} unit="min" onChange={onChange} />);
    expect(screen.getByRole('spinbutton', { name: 'Work' })).toHaveValue(60);
    expect(screen.getByRole('group', { name: 'Work' })).toHaveTextContent('min');
    expect(screen.getByRole('button', { name: 'More work' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Less work' }));
    expect(onChange).toHaveBeenCalledWith(59);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Work' }), { target: { value: '99' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Work' }), { target: { value: '40' } });
    expect(onChange).toHaveBeenLastCalledWith(40);
    rerender(<StepperRow label="Work" value={1} min={1} max={60} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Less work' })).toBeDisabled();
  });

  it('slides a value and says it in words', () => {
    const onChange = vi.fn();
    render(<SliderRow label="Text size" value={16} min={12} max={24} format={(v) => `${v} px`} onChange={onChange} />);
    const slider = screen.getByRole('slider', { name: 'Text size' });
    expect(slider).toHaveAttribute('aria-valuetext', '16 px');
    fireEvent.change(slider, { target: { value: '18' } });
    expect(onChange).toHaveBeenCalledWith(18);
  });

  it('picks one of a few choice rows', () => {
    const onChange = vi.fn();
    render(<ChoiceRows label="Background map" choices={[{ id: 'osm', label: 'OpenStreetMap', hint: 'Streets' }, { id: 'outline', label: 'Outline only' }]} value="osm" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: /OpenStreetMap/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Outline only/ }));
    expect(onChange).toHaveBeenCalledWith('outline');
  });

  it('shows a state in words with its action', () => {
    const onAction = vi.fn();
    render(<StatusRow label="Compass" tone="ok" status="Connected" action="Test" onAction={onAction} />);
    expect(screen.getByText('Connected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it('names a repeated action by its row', () => {
    render(<StatusRow label="Docker" tone="ok" status="Running" action="Restart" actionName="Restart Docker" onAction={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Restart Docker' })).toHaveTextContent('Restart');
  });
});

describe('TextRow', () => {
  it('saves trimmed text and closes, refuses what validate refuses, and keeps a failed save open with its reason', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Taken')).mockResolvedValue(undefined);
    render(<TextRow label="Name" value="Ann" onSave={onSave} validate={(t) => (t.length < 2 ? 'Too short' : null)} />);
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    const field = screen.getByLabelText('Name', { selector: 'input' });
    fireEvent.change(field, { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Too short');
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '  Anna  ' } });
    fireEvent.submit(field);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Taken'));
    fireEvent.submit(field);
    await waitFor(() => expect(screen.queryByLabelText('Name', { selector: 'input' })).toBeNull());
    expect(onSave).toHaveBeenLastCalledWith('Anna');
  });

  it('holds the blocker while open and changed', () => {
    const blocker = { setDirty: vi.fn(), clearDirty: vi.fn() };
    const useUnsaved = createUnsavedText(() => blocker);
    render(<TextRow label="Address" value="" onSave={vi.fn()} useUnsaved={useUnsaved} dirtyKey="address" />);
    expect(blocker.setDirty).toHaveBeenLastCalledWith('address', false);
    fireEvent.click(screen.getByRole('button', { name: /Address/ }));
    fireEvent.change(screen.getByLabelText('Address', { selector: 'input' }), { target: { value: 'x' } });
    expect(blocker.setDirty).toHaveBeenLastCalledWith('address', true);
  });

  it('createUnsavedText lets go when the field goes', () => {
    const blocker = { setDirty: vi.fn(), clearDirty: vi.fn() };
    const useUnsaved = createUnsavedText(() => blocker);
    const { unmount } = renderHook(() => useUnsaved('k', true));
    expect(blocker.setDirty).toHaveBeenCalledWith('k', true);
    unmount();
    expect(blocker.clearDirty).toHaveBeenCalledWith('k');
  });
});

describe('DangerZone', () => {
  it('confirms only when its fields allow, with Enter too', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <DangerZone>
        <DangerRow label="Delete workspace" open>
          <DangerConfirm consequence="Everything in it is removed." confirmLabel="Delete workspace" disabled onConfirm={onConfirm}>
            <input aria-label="Workspace name" />
          </DangerConfirm>
        </DangerRow>
      </DangerZone>,
    );
    expect(screen.getByRole('region', { name: 'Danger zone' })).toHaveTextContent('Everything in it is removed.');
    fireEvent.submit(screen.getByLabelText('Workspace name'));
    expect(onConfirm).not.toHaveBeenCalled();
    rerender(
      <DangerZone>
        <DangerRow label="Delete workspace" open>
          <DangerConfirm consequence="Everything in it is removed." confirmLabel="Delete workspace" onConfirm={onConfirm}>
            <input aria-label="Workspace name" />
          </DangerConfirm>
        </DangerRow>
      </DangerZone>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete workspace' })[1] as HTMLElement);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe('statistics', () => {
  it('says each figure in words and names a sparkline by its range', () => {
    render(
      <StatsGroup title="Usage">
        <StatTiles label="Usage">
          <StatTile label="Requests" value="1,204" hint="last 24 h" trend={{ label: 'Requests per hour', points: [{ at: '10:00', value: 2 }, { at: '11:00', value: 9 }, { at: '12:00', value: 4 }] }} />
        </StatTiles>
      </StatsGroup>,
    );
    expect(screen.getByRole('region', { name: 'Usage' })).toHaveTextContent('1,204');
    expect(screen.getByRole('img', { name: 'Requests per hour: 2 to 4, highest 9 (11:00)' })).toBeInTheDocument();
  });

  it('draws no sparkline from one point, and bars on one scale', () => {
    const { container } = render(<Sparkline label="x" points={[{ at: 'a', value: 1 }]} />);
    expect(container.querySelector('svg')).toBeNull();
    render(<StatBars label="By kind" bars={[{ id: 'a', label: 'Images', value: 50 }, { id: 'b', label: 'Video', value: 100 }]} format={(v) => `${v} MB`} />);
    const list = screen.getByRole('list', { name: 'By kind' });
    expect(list).toHaveTextContent('50 MB');
    expect(list.querySelectorAll('[style]')[0]).toHaveStyle({ width: '50%' });
  });
});

describe('the model', () => {
  it('finds settings by every word, and leaves out pages a viewer may not see', () => {
    expect(searchSettings('  ', LABELS, ENTRIES)).toEqual([]);
    expect(searchSettings('dark', LABELS, ENTRIES).map((e) => e.label)).toEqual(['Theme', 'Version history']);
    expect(searchSettings('appearance compact', LABELS, ENTRIES).map((e) => e.label)).toEqual(['Density']);
    expect(visibleGroups(GROUPS, (page) => !page.only).map((g) => g.title)).toEqual(['You']);
  });
});

describe('the lists of pages', () => {
  it('marks the current page in the pane and finds only visible settings', async () => {
    const groups = visibleGroups(GROUPS, (page) => !page.only);
    await renderInRouter(<SettingsNav groups={groups} entries={ENTRIES} labels={LABELS} href={href} />, '/settings/account');
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), { target: { value: 'dark' } });
    expect(screen.getByRole('link', { name: 'Theme · Appearance' })).toBeInTheDocument();
    expect(screen.queryByText(/Version history/)).toBeNull();
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
  });

  it('shows a page number with its words, and none at 0', async () => {
    await renderInRouter(<SettingsNav groups={GROUPS} entries={ENTRIES} labels={LABELS} href={href} badges={{ account: { count: 2, label: '2 need you' }, appearance: { count: 0, label: 'none' } }} />, '/settings/members');
    expect(screen.getByRole('link', { name: 'Profile, 2 need you' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Appearance' })).toBeInTheDocument();
  });

  it('lists the groups on a phone, says when nothing matches, and passes axe', async () => {
    await renderInRouter(
      <SettingsPageFrame title="Settings" description="Everything." line="settings">
        <PhoneSettingsList groups={GROUPS} entries={ENTRIES} labels={LABELS} href={href} />
      </SettingsPageFrame>,
    );
    expect(screen.getByRole('region', { name: 'Workspace' })).toHaveTextContent('Storage');
    act(() => {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    });
    expect(screen.getByText(/No settings match/)).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('the Appearance pictures', () => {
  it('marks the chosen theme and density pressed and picks another', () => {
    const onTheme = vi.fn();
    const onDensity = vi.fn();
    render(
      <>
        <ThemeCards value="system" onChange={onTheme} />
        <DensityCards value="comfortable" onChange={onDensity} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Match the system' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(onTheme).toHaveBeenCalledWith('dark');
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(onDensity).toHaveBeenCalledWith('compact');
    expect(screen.queryByRole('button', { name: 'E-ink' })).toBeNull();
  });

  it('adds an E-ink card for an app with that mode; while it is on, only it is pressed', () => {
    const onEink = vi.fn();
    const { rerender } = render(<ThemeCards value="light" onChange={() => undefined} eink={{ on: false, onPick: onEink }} />);
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'E-ink' }));
    expect(onEink).toHaveBeenCalled();
    rerender(<ThemeCards value="light" onChange={() => undefined} eink={{ on: true, onPick: onEink }} />);
    expect(screen.getByRole('button', { name: 'E-ink' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('AppearanceSettings: theme and density cards, then the app’s own groups (Drift)', async () => {
    const onTheme = vi.fn();
    const onDensity = vi.fn();
    render(
      <AppearanceSettings theme="dark" onTheme={onTheme} density="compact" onDensity={onDensity}>
        <Group title="Sidebar" foot="Saved on this device.">
          <SegmentedRow line="recent" label="Recent items" options={[{ id: '3', label: '3' }, { id: '5', label: '5' }]} value="5" onChange={() => undefined} />
        </Group>
      </AppearanceSettings>,
    );
    const page = screen.getByTestId('appearance-settings');
    expect(page).toHaveClass('space-y-6');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    fireEvent.click(screen.getByRole('button', { name: 'Comfortable' }));
    expect(onTheme).toHaveBeenCalledWith('light');
    expect(onDensity).toHaveBeenCalledWith('comfortable');
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label') ?? r.textContent?.slice(0, 7));
    expect(regions.indexOf('Sidebar')).toBeGreaterThan(regions.indexOf('Density'));
    expect(await axeViolations()).toEqual([]);
  });

  it('AppearanceSettings: only the theme cards without a density (Harbour passes one; Yard has none), with the e-ink card when given', () => {
    const onEink = vi.fn();
    render(<AppearanceSettings theme="light" onTheme={() => undefined} eink={{ on: false, onPick: onEink }} />);
    expect(screen.queryByRole('button', { name: 'Compact' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'E-ink' }));
    expect(onEink).toHaveBeenCalled();
  });
});
