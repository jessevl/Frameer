/**
 * @file navigationBlockerStore.test.ts
 * @description The unsaved-changes register: dirty while any part is dirty, clean once each clears or all are cleared.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useNavigationBlockerStore } from './navigationBlockerStore';

const store = () => useNavigationBlockerStore.getState();

describe('navigationBlockerStore', () => {
  beforeEach(() => store().clearAllDirty());

  it('is dirty while any registered part is dirty', () => {
    store().setDirty('editor', true);
    store().setDirty('form', false);
    expect(store().isDirty).toBe(true);
    expect(store().dirtyComponents).toEqual({ editor: true, form: false });
    store().setDirty('editor', false);
    expect(store().isDirty).toBe(false);
  });

  it('forgets a part that clears', () => {
    store().setDirty('editor', true);
    store().setDirty('form', true);
    store().clearDirty('editor');
    expect(store().dirtyComponents).toEqual({ form: true });
    expect(store().isDirty).toBe(true);
    store().clearDirty('form');
    expect(store().isDirty).toBe(false);
  });

  it('clears everything at once', () => {
    store().setDirty('a', true);
    store().setDirty('b', true);
    store().clearAllDirty();
    expect(store().dirtyComponents).toEqual({});
    expect(store().isDirty).toBe(false);
  });
});
