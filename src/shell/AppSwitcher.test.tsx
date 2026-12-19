/**
 * @file AppSwitcher.test.tsx
 * @description parseSuiteApps keeps known apps with http(s) addresses once, in the suite's order; useSuiteApps loads once and survives a failure; AppSwitcher draws nothing without other apps, opens a menu of links with this app marked current, moves with the arrow keys, closes on Escape with focus back on the button, and passes axe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { axeViolations } from '../test/axe';
import { AppSwitcher, SuiteAppsList } from './AppSwitcher';
import { parseSuiteApps, resetSuiteApps, useSuiteApps, type SuiteLink } from './suiteApps';

const APPS: SuiteLink[] = [
  { app: 'drift', name: 'Drift', url: 'https://drift.home' },
  { app: 'harbour', name: 'Harbour', url: 'https://harbour.home' },
  { app: 'yard', name: 'Yard', url: 'https://nas.local' },
];

describe('parseSuiteApps', () => {
  it('keeps known apps with http(s) addresses, once each, in the suite order', () => {
    const got = parseSuiteApps({
      apps: [
        { id: 'yard', name: 'Yard', url: 'https://nas.local/' },
        { name: 'Drift', url: 'https://drift.home' },
        { id: 'drift', url: 'https://other.home' },
        { id: 'notes', url: 'https://notes.home' },
        { id: 'reel', url: 'javascript:alert(1)' },
        { id: 'harbour', url: 'not a url' },
        null,
      ],
    });
    expect(got).toEqual([
      { app: 'drift', name: 'Drift', url: 'https://drift.home' },
      { app: 'yard', name: 'Yard', url: 'https://nas.local' },
    ]);
  });

  it('answers an empty list for anything else', () => {
    expect(parseSuiteApps(null)).toEqual([]);
    expect(parseSuiteApps({ apps: 'drift' })).toEqual([]);
  });
});

describe('useSuiteApps', () => {
  afterEach(() => resetSuiteApps());

  it('loads once and shares the answer', async () => {
    const load = vi.fn().mockResolvedValue({ apps: [{ id: 'drift', url: 'https://drift.home' }] });
    const first = renderHook(() => useSuiteApps(load));
    await waitFor(() => expect(first.result.current).toHaveLength(1));
    const second = renderHook(() => useSuiteApps(load));
    expect(second.result.current).toHaveLength(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stays empty when the call fails or is not enabled', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('401'));
    const { result } = renderHook(() => useSuiteApps(failing));
    await act(async () => {});
    expect(result.current).toEqual([]);
    resetSuiteApps();
    const off = vi.fn();
    renderHook(() => useSuiteApps(off, false));
    expect(off).not.toHaveBeenCalled();
  });
});

describe('AppSwitcher', () => {
  it('draws nothing when no other app is installed', () => {
    const { container } = render(<AppSwitcher current="drift" apps={[APPS[0] as SuiteLink]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens a menu of the other apps, this one marked current', () => {
    render(<AppSwitcher current="harbour" apps={APPS} currentUrl="https://harbour.home" />);
    const button = screen.getByRole('button', { name: 'Switch app' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Suite apps' })).toBeInTheDocument();
    const items = screen.getAllByRole('menuitem');
    expect(items.map((a) => a.getAttribute('href'))).toEqual(['https://drift.home', 'https://nas.local']);
    expect(document.querySelector('.fr-switch [aria-current="true"]')).toHaveTextContent('Harbour');
    expect(document.activeElement).toBe(items[0]);
  });

  it('moves with the arrow keys and closes on Escape with focus back on the button', () => {
    render(<AppSwitcher current="harbour" apps={APPS} />);
    const button = screen.getByRole('button', { name: 'Switch app' });
    fireEvent.click(button);
    const menu = screen.getByRole('menu');
    const items = screen.getAllByRole('menuitem');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes on a press outside', () => {
    render(<AppSwitcher current="harbour" apps={APPS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch app' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('passes axe while open', async () => {
    render(<AppSwitcher current="yard" apps={APPS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch app' }));
    expect(await axeViolations()).toEqual([]);
  });
});

describe('SuiteAppsList', () => {
  it('lists the other apps as links under a heading, and runs onNavigate on a press', () => {
    const onNavigate = vi.fn();
    render(<SuiteAppsList current="drift" apps={APPS} onNavigate={onNavigate} />);
    const nav = screen.getByRole('navigation', { name: 'Suite apps' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://harbour.home', 'https://nas.local']);
    fireEvent.click(links[0] as HTMLElement);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('draws nothing without another app, and passes axe', async () => {
    const { container, rerender } = render(<SuiteAppsList current="drift" apps={[APPS[0] as SuiteLink]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SuiteAppsList current="drift" apps={APPS} />);
    expect(await axeViolations()).toEqual([]);
  });
});
