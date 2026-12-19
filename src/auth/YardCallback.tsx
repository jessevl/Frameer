/**
 * @file YardCallback.tsx
 * @description `/suite/callback`: where Yard sends the browser back with the id token in the fragment. It clears the fragment, checks `state`, posts the token through the app's `signIn` and lands where the person started. A failed sign-in says why in plain words and offers another try (with Yard when the app is managed, else back to `backTo`); nothing here is a dead end. The app gives its sign-in, its frame (or brand) and its Yard details.
 * Used by: the apps' /suite/callback route.
 */
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import Button from '../components/ui/Button';
import { AuthShell } from '../shell/AuthShell';
import { readYardCallback, type YardSignIn } from './yardSignIn';

export interface YardCallbackProps {
  /** The app's flow from `createYardSignIn` (its storage keys). */
  flow: YardSignIn;
  /** Posts the id token and nonce (the app's `/api/suite/signin`). A rejection is shown through `errorMessage`. */
  signIn: (idToken: string, nonce: string) => Promise<unknown>;
  /** Whether the app runs under Yard, and where Yard is: "Try again with Yard" starts a new sign-in there. */
  yard: { managed: boolean; yardUrl: string; clientId: string };
  /** The app's signed-out frame, given the title and the page's content. Without it, Frameer's `AuthShell` with `brand`. */
  frame?: ComponentType<{ title: string; children: ReactNode }>;
  /** The mark and name at the top of Frameer's `AuthShell` (`AuthBrand`), when there is no `frame`. */
  brand?: ReactNode;
  /** Where "Back to sign in" goes when the app is not managed; `/` by default (Reel: `/login`). */
  backTo?: string;
  /** The words for a failed sign-in; by default the error's own message, else "Sign-in with Yard failed." */
  errorMessage?: (error: unknown) => string;
}

type Arrival = { error: string } | { idToken: string; nonce: string; returnTo: string };

/** What the returned link says before anything is posted: why it cannot be used, or the token and nonce to post. */
function readArrival(flow: YardSignIn): Arrival {
  const callback = readYardCallback();
  const start = flow.takeYardStart(callback.state);
  if (callback.error) return { error: `Yard did not sign you in (${callback.error}).` };
  if (!callback.idToken) return { error: 'This sign-in link has no token. Try again.' };
  if (!start) return { error: 'This sign-in link was not started here. Try again.' };
  return { idToken: callback.idToken, ...start };
}

const defaultMessage = (error: unknown) => (error instanceof Error ? error.message : 'Sign-in with Yard failed.');

export function YardCallback({ flow, signIn, yard, frame, brand, backTo = '/', errorMessage = defaultMessage }: YardCallbackProps) {
  const router = useRouter();
  const [arrival] = useState(() => readArrival(flow));
  const [failure, setFailure] = useState<string | null>(null);
  const started = useRef(false);
  const error = 'error' in arrival ? arrival.error : failure;

  useEffect(() => {
    // StrictMode runs effects twice, and an app may pass new functions on each render: the token is posted only once.
    if ('error' in arrival || started.current) return;
    started.current = true;
    void signIn(arrival.idToken, arrival.nonce)
      .then(() => {
        flow.takeReturn();
        router.history.replace(arrival.returnTo);
      })
      .catch((err: unknown) => setFailure(errorMessage(err)));
  }, [arrival, router, flow, signIn, errorMessage]);

  const Frame = frame;
  const shell = (title: string, content: ReactNode) =>
    Frame ? (
      <Frame title={title}>{content}</Frame>
    ) : (
      <AuthShell brand={brand} title={title}>
        {content}
      </AuthShell>
    );
  if (error === null) {
    return shell(
      'One moment',
      <p role="status" className="text-sm text-[var(--ink-2)]">
        Signing you in with Yard…
      </p>,
    );
  }
  return shell(
    'Could not sign you in',
      <div className="space-y-4">
        <p role="alert" className="text-sm text-[var(--ink-2)]">
          {error}
        </p>
        {yard.managed ? (
          <Button type="button" variant="primary" size="md" className="w-full" onClick={() => flow.startYardSignIn(yard.yardUrl, yard.clientId)}>
            Try again with Yard
          </Button>
        ) : (
          <Button type="button" variant="primary" size="md" className="w-full" onClick={() => router.history.replace(backTo)}>
            Back to sign in
          </Button>
        )}
      </div>,
  );
}
