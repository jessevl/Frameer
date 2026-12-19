/**
 * @file Select.test.tsx
 * @description Type-ahead on the select: a letter on the closed trigger picks the next match, and letters typed in the
 * open menu build one search (once each, also under StrictMode) that starts over after a pause.
 */
import React, { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Select from './Select';

const options = [
  { value: 'apple', label: 'Apple' },
  { value: 'cherry', label: 'Cherry' },
  { value: 'cranberry', label: 'Cranberry' },
  { value: 'currant', label: 'Currant' },
];

const trigger = () => screen.getByRole('combobox', { name: 'Fruit' });

/** A keydown with a set time stamp, so the type-ahead pause is under the test's control. */
const key = (k: string, at: number) => {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: at });
  fireEvent(trigger(), event);
};
const activeLabel = () => {
  const id = trigger().getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent : null;
};

describe('Select type-ahead', () => {
  it('picks the next match with a letter on the closed trigger', () => {
    const onChange = vi.fn();
    render(<Select aria-label="Fruit" value="apple" onChange={onChange} options={options} />);
    key('c', 1000);
    expect(onChange).toHaveBeenCalledWith('cherry');
  });

  it('builds one search from letters typed in the open menu, once each under StrictMode, and starts over after a pause', () => {
    render(
      <StrictMode>
        <Select aria-label="Fruit" value="apple" onChange={() => {}} options={options} />
      </StrictMode>,
    );
    key('ArrowDown', 1000);
    key('c', 1100);
    expect(activeLabel()).toBe('Cherry');
    key('r', 1200);
    expect(activeLabel()).toBe('Cranberry');
    key('u', 3000);
    expect(activeLabel()).toBe('Cranberry');
    key('c', 4000);
    key('u', 4100);
    expect(activeLabel()).toBe('Currant');
  });
});
