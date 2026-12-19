/**
 * @file YardCallback.test.tsx
 * @description /suite/callback: a returned token with the right state is posted with the saved nonce and the person lands where they started (and the remembered page is forgotten); a tampered return lands on the root; a state that was not started here, a link without a token or Yard's own error is refused in words and nothing is posted; a refused sign-in shows the app's words; each option: `frame` against `brand`, `backTo`, `errorMessage`, and "Try again with Yard" when managed.
 */
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YardCallback, type YardCallbackProps } from './YardCallback';
import { createYardSignIn } from './yardSignIn';

const KEY = 'app.yard-signin';
const RETURN_KEY = 'app.sign-in-return';
const flow = createYardSignIn({ key: KEY, returnKey: RETURN_KEY });
const MANAGED = { managed: true, yardUrl: 'https://box.local', clientId: 'app' };

async function arrive(hash: string, props: Partial<YardCallbackProps> = {}, saved?: object) {
  sessionStorage.clear();
  if (saved) sessionStorage.setItem(KEY, JSON.stringify(saved));
  window.history.replaceState(null, '', `/suite/callback${hash}`);
  const signIn = props.signIn ?? vi.fn(() => Promise.resolve());
  const page = () => <YardCallback flow={flow} yard={MANAGED} brand={<p>The brand</p>} {...props} signIn={signIn} />;
  const root = createRootRoute();
  const callback = createRoute({ getParentRoute: () => root, path: '/suite/callback', component: page });
  const title = createRoute({ getParentRoute: () => root, path: '/title/$id', component: () => <p>The title page</p> });
  const login = createRoute({ getParentRoute: () => root, path: '/login', component: () => <p>The sign-in page</p> });
  const home = createRoute({ getParentRoute: () => root, path: '/', component: () => <p>The home page</p> });
  const router = createRouter({ routeTree: root.addChildren([callback, title, login, home]), history: createMemoryHistory({ initialEntries: ['/suite/callback'] }) });
  await act(() => router.load());
  render(<RouterProvider router={router} />);
  return { router, signIn };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); // the router restores scroll; jsdom has none
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('YardCallback', () => {
  it('posts the token with the saved nonce, clears the fragment and lands where the person started', async () => {
    const { router, signIn } = await arrive('#id_token=tok&state=s1', {}, { state: 's1', nonce: 'n1', returnTo: '/title/42' });
    await screen.findByText('The title page');
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith('tok', 'n1');
    expect(window.location.hash).toBe('');
    expect(router.state.location.pathname).toBe('/title/42');
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('shows that it is signing in, then forgets the remembered page once signed in', async () => {
    let release = () => {};
    const signIn = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    await arrive('#id_token=tok&state=s1', { signIn }, { state: 's1', nonce: 'n1', returnTo: '/title/42' });
    sessionStorage.setItem(RETURN_KEY, '/title/42');
    expect(screen.getByRole('status').textContent).toBe('Signing you in with Yard…');
    expect(screen.getByText('The brand')).toBeInTheDocument();
    await act(async () => release());
    await screen.findByText('The title page');
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });

  it.each(['//evil.example/x', 'https://evil.example', '/\\evil.example'])('lands on the root, not %s, when the saved start is tampered with', async (bad) => {
    const { router, signIn } = await arrive('#id_token=tok&state=s1', {}, { state: 's1', nonce: 'n1', returnTo: bad });
    await screen.findByText('The home page');
    expect(signIn).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/');
  });

  it('refuses a state that was not started here, posts nothing and offers Yard again when managed', async () => {
    const assign = vi.fn();
    const { signIn } = await arrive('#id_token=tok&state=s1', {}, { state: 'other', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('This sign-in link was not started here. Try again.'));
    expect(signIn).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Could not sign you in' })).toBeInTheDocument();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign, origin: 'https://app.box.local', pathname: '/suite/callback', search: '' } as Location);
    fireEvent.click(screen.getByRole('button', { name: 'Try again with Yard' }));
    expect(String(assign.mock.calls[0]?.[0])).toMatch(/^https:\/\/box\.local\/authorize\?client_id=app&/);
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
  });

  it('says so when the link has no token', async () => {
    await arrive('#state=s1', {}, { state: 's1', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('This sign-in link has no token. Try again.'));
  });

  it('passes on Yard’s own error', async () => {
    await arrive('#error=access_denied&state=s1', {}, { state: 's1', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Yard did not sign you in (access_denied).'));
  });

  it('shows the error’s own message by default when the sign-in is refused, and stays', async () => {
    const signIn = vi.fn(() => Promise.reject(new Error("You don't have access to Reel. Ask your Yard admin.")));
    const { router } = await arrive('#id_token=tok&state=s1', { signIn }, { state: 's1', nonce: 'n1', returnTo: '/title/42' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe("You don't have access to Reel. Ask your Yard admin."));
    expect(router.state.location.pathname).toBe('/suite/callback');
  });

  it('says "Sign-in with Yard failed." for a refusal that is not an Error', async () => {
    const signIn = vi.fn(() => Promise.reject('nope'));
    await arrive('#id_token=tok&state=s1', { signIn }, { state: 's1', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Sign-in with Yard failed.'));
  });

  it('uses the app’s words for a refusal (errorMessage)', async () => {
    const signIn = vi.fn(() => Promise.reject(new Error('raw')));
    const errorMessage = vi.fn(() => 'Sign-in with Yard failed');
    await arrive('#id_token=tok&state=s1', { signIn, errorMessage }, { state: 's1', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Sign-in with Yard failed'));
    expect(errorMessage).toHaveBeenCalledWith(new Error('raw'));
  });

  it('draws the app’s own frame (frame) instead of the brand', async () => {
    const frame = ({ title, children }: { title: string; children: ReactNode }) => (
      <section aria-label="App frame">
        <h2>{title}</h2>
        {children}
      </section>
    );
    await arrive('#state=s1', { frame }, { state: 's1', nonce: 'n1', returnTo: '/' });
    await waitFor(() => expect(screen.getByRole('region', { name: 'App frame' })).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Could not sign you in' })).toBeInTheDocument();
    expect(screen.queryByText('The brand')).toBeNull();
  });

  it.each([
    [undefined, 'The home page'],
    ['/login', 'The sign-in page'],
  ])('goes back to sign in at %s when the app is not managed (backTo)', async (backTo, page) => {
    await arrive('#state=s1', { yard: { ...MANAGED, managed: false }, backTo }, { state: 's1', nonce: 'n1', returnTo: '/' });
    fireEvent.click(await screen.findByRole('button', { name: 'Back to sign in' }));
    await screen.findByText(page);
    expect(screen.queryByRole('button', { name: 'Try again with Yard' })).toBeNull();
  });
});
