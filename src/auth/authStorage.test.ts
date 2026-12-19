/**
 * @file authStorage.test.ts
 * @description Tests where a session is stored: localStorage when kept, sessionStorage when not, that sign-out clears both, that the app's key is read as it was, and that a sign-out in another tab is followed.
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from 'vitest';
import PocketBase, { BaseAuthStore } from 'pocketbase';
import { createKeepSignedInStore } from './authStorage';

const newStore = (key: string) => createKeepSignedInStore(BaseAuthStore, key);

const KEY = 'test-auth';
const RECORD = { id: 'u1', collectionId: 'c', collectionName: 'users' };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('createKeepSignedInStore', () => {
  it('is a PocketBase auth store the client takes', () => {
    const store = newStore(KEY);
    expect(store).toBeInstanceOf(BaseAuthStore);
    const pb = new PocketBase('/', store);
    expect(pb.authStore).toBe(store);
    store.save('tok', RECORD);
    expect(pb.authStore.isValid).toBe(false); // not a JWT: PocketBase's own check still runs
    expect(store.model?.id).toBe('u1');
  });

  it('keeps the session in localStorage by default', () => {
    const store = newStore(KEY);
    store.save('tok', RECORD);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toMatchObject({ token: 'tok' });
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(store.token).toBe('tok');
    expect(store.record?.id).toBe('u1');
  });

  it('keeps the session for the tab only when asked, and moves it out of localStorage', () => {
    localStorage.setItem(KEY, JSON.stringify({ token: 'old', record: RECORD }));
    const store = newStore(KEY);
    store.setKeepSignedIn(false);
    store.save('tok', RECORD);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(KEY) ?? '{}')).toMatchObject({ token: 'tok' });
    expect(store.token).toBe('tok');
  });

  it('remembers on reload that the session was not kept, so a refreshed token stays in the tab', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ token: 'tok', record: RECORD }));
    const store = newStore(KEY);
    expect(store.token).toBe('tok');
    store.save('tok2', RECORD);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(KEY) ?? '{}')).toMatchObject({ token: 'tok2' });
  });

  it('clears both places on sign-out and tells listeners', () => {
    const store = newStore(KEY);
    let changes = 0;
    store.onChange(() => (changes += 1));
    store.save('tok', RECORD);
    store.clear();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(store.token).toBe('');
    expect(changes).toBe(2);
  });

  it("reads a session the app saved before under its own key, so nobody is signed out by the move", () => {
    localStorage.setItem('drift_auth', JSON.stringify({ token: 'kept', record: RECORD }));
    expect(newStore('drift_auth').token).toBe('kept');
    expect(newStore('harbour_auth').token).toBe('');
  });

  it('follows a sign-out made in another tab', () => {
    localStorage.setItem(KEY, JSON.stringify({ token: 'tok', record: RECORD }));
    const store = newStore(KEY);
    let changes = 0;
    store.onChange(() => (changes += 1));
    localStorage.removeItem(KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: 'another-key' }));
    expect(changes).toBe(0);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(changes).toBe(1);
    expect(store.token).toBe('');
  });
});
