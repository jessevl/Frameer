/**
 * @file index.ts
 * @description The sign-in kit (`@frameer/ui/auth`, in an app `@frameer/auth`): the browser's half of signing in through Yard (`createYardSignIn`, `readYardCallback`, `authorizeUrl`), the `/suite/callback` page (`YardCallback`), the claim link's two calls (`lookupClaim`, `acceptClaim`) and the PocketBase auth store behind "Keep me signed in" (`createKeepSignedInStore`, given the app's `BaseAuthStore`, so Frameer does not need the `pocketbase` SDK). The buttons and strips of a managed sign-in page (`ContinueWithYard`, `ManagedByYard`) are in the shell. See docs/components.md, "Sign-in kit".
 * Used by: the suite apps' sign-in, callback and claim pages and their PocketBase client.
 */
export { YARD_CALLBACK_PATH, authorizeUrl, createYardSignIn, readYardCallback, type YardCallbackFragment, type YardSignIn, type YardSignInOptions } from './yardSignIn';
export { YardCallback, type YardCallbackProps } from './YardCallback';
export { acceptClaim, lookupClaim, type ClaimAccept, type ClaimDetails, type ClaimLookup } from './claim';
export { createKeepSignedInStore, type AuthStoreBase, type AuthStoreRecord, type KeepSignedInStore } from './authStorage';
