/**
 * @file authStorage.ts
 * @description The PocketBase auth store behind "Keep me signed in": the token and user record live in localStorage (kept across restarts) or, when the person unchecked the box, in sessionStorage (gone when the tab or window closes).
 * Used by: the apps' client.ts (the one PocketBase instance) and, through `setKeepSignedIn`, their sign-in form.
 *
 * The app passes PocketBase's `BaseAuthStore` class in (`createKeepSignedInStore(BaseAuthStore, key)`), so Frameer does not
 * import the `pocketbase` SDK and an app without it (Lighthouse, Reel) still compiles Frameer's source.
 *
 * It replaces PocketBase's LocalAuthStore, which only knows localStorage. The stored shape is the same
 * (`{ token, record }` under one key), so a session saved by the older store is still read. The choice is made before
 * the sign-in request and applies to every later save of the same session, such as a token refresh. localStorage changes
 * made in another tab (sign-out) are followed, as LocalAuthStore does.
 */
/** A signed-in record as PocketBase's `AuthRecord` (a record model, or null). */
export type AuthStoreRecord = { [key: string]: unknown } | null;

/** What the store needs of PocketBase's `BaseAuthStore`; pass that class to `createKeepSignedInStore`. */
export interface AuthStoreBase {
  readonly token: string;
  readonly record: AuthStoreRecord;
  save(token: string, record?: AuthStoreRecord): void;
  clear(): void;
}

/** The app's auth store with the "Keep me signed in" choice. */
export type KeepSignedInStore<S extends AuthStoreBase> = S & {
  /** Chooses where the next saved session goes. Call it before signing in. */
  setKeepSignedIn: (keep: boolean) => void;
};

interface Stored {
  token?: string;
  record?: AuthStoreRecord;
}

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null; // blocked storage (private windows, embedded frames): the session then lives in memory only
  }
}

/** A `Base` (PocketBase's `BaseAuthStore`) that keeps its session under `key`: in localStorage when kept, else in sessionStorage. */
export function createKeepSignedInStore<S extends AuthStoreBase>(Base: new () => S, key: string): KeepSignedInStore<S> {
  const Parent: new () => AuthStoreBase = Base;

  class KeepSignedIn extends Parent {
    private keep: boolean;
    private memory: Stored = {};

    constructor() {
      super();
      // A session found only in sessionStorage was started without "Keep me signed in".
      this.keep = !(storage('session')?.getItem(key) && !storage('local')?.getItem(key));
      if (typeof window !== 'undefined') {
        window.addEventListener('storage', (event) => {
          if (event.key !== key) return;
          const stored = this.read();
          if (stored.token) super.save(stored.token, stored.record ?? null);
          else super.clear();
        });
      }
    }

    setKeepSignedIn(keep: boolean) {
      this.keep = keep;
    }

    private read(): Stored {
      for (const kind of ['local', 'session'] as const) {
        const raw = storage(kind)?.getItem(key);
        if (!raw) continue;
        try {
          const parsed: unknown = JSON.parse(raw);
          if (typeof parsed === 'object' && parsed !== null) return parsed as Stored; // our own JSON, written by save()
        } catch {
          // an unreadable entry counts as no session
        }
      }
      return this.memory;
    }

    override get token(): string {
      return this.read().token ?? '';
    }

    override get record(): AuthStoreRecord {
      return this.read().record ?? null;
    }

    /** PocketBase's older name for `record`. */
    get model(): AuthStoreRecord {
      return this.record;
    }

    override save(token: string, record?: AuthStoreRecord) {
      const value: Stored = { token, record: record ?? null };
      const [keepIn, dropFrom] = this.keep ? (['local', 'session'] as const) : (['session', 'local'] as const);
      try {
        storage(dropFrom)?.removeItem(key);
        const target = storage(keepIn);
        if (target) target.setItem(key, JSON.stringify(value));
        else this.memory = value;
      } catch {
        this.memory = value; // quota or blocked: the session survives until the page closes
      }
      super.save(token, record);
    }

    override clear() {
      this.memory = {};
      for (const kind of ['local', 'session'] as const) {
        try {
          storage(kind)?.removeItem(key);
        } catch {
          // nothing to remove
        }
      }
      super.clear();
    }
  }

  // KeepSignedIn extends Base, so the instance is an S; TypeScript cannot see through the widened `Parent`.
  return new KeepSignedIn() as unknown as KeepSignedInStore<S>;
}
