/**
 * @file Button.test.tsx
 * @description Button and IconButton show the keyboard's focus in the --focus-ring coral, with a paper gap so the ring stands apart from a coral fill.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import Button from './Button';
import IconButton from './IconButton';

describe('focus ring', () => {
  it('is the --focus-ring token on Button and IconButton', () => {
    render(
      <>
        <Button>Save</Button>
        <IconButton aria-label="Close">x</IconButton>
      </>,
    );
    for (const button of [screen.getByRole('button', { name: 'Save' }), screen.getByRole('button', { name: 'Close' })]) {
      expect(button.className).toContain('focus-visible:ring-[var(--focus-ring)]');
      expect(button.className).toContain('focus-visible:ring-offset-[var(--paper)]');
    }
  });
});
