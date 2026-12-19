# Usage

The [README](../README.md#usage) shows how to add Frameer to an app.

## Entry points

| Export | Description |
|--------|-------------|
| `@frameer/ui` | Main entry - all exports |
| `@frameer/ui/components` | All UI components |
| `@frameer/ui/components/ui` | Core UI primitives |
| `@frameer/ui/components/ui/date` | Date and time pickers, with the wall-date helpers |
| `@frameer/ui/hooks` | React hooks |
| `@frameer/ui/stores` | Zustand stores |
| `@frameer/ui/lib` | Utility functions |
| `@frameer/ui/clay` | The clay kit: isometric shapes, the clay palette, `ClayCanvas`, `PictureBox` |
| `@frameer/ui/clay/house` | The clay engine: house and close-up pictures from a scene model |
| `@frameer/ui/settings` | The settings kit: rows, groups, the page frame, the pane and phone lists, statistics (see [Settings kit](components.md#settings-kit)) |
| `@frameer/ui/build` | Vite plugins for an app's `vite.config.ts`: `lazyLucideCatalogue`, `entryBundleGuard` |
| `@frameer/ui/sw` | Service worker parts (no React, no DOM): precache, activation, shell and static serving (see [Shared app parts](components.md#shared-app-parts)) |
| `@frameer/ui/auth` | The sign-in kit: sign-in through Yard, the `/suite/callback` page, the claim link, the "Keep me signed in" auth store (see [Sign-in kit](components.md#sign-in-kit)) |
| `@frameer/ui/icons` | The icon set: `LineIcon`, the Lucide picker parts and the app marks |
| `@frameer/ui/shell` | The app frame: rail, pane, bar and phone tab bar (see [Components](components.md)) |
| `@frameer/ui/styles/tokens.css` | Design tokens: colours, type, spacing, shadows, light and dark |
| `@frameer/ui/styles/base.css` | Base styles. Import it after the tokens |
| `@frameer/ui/styles/<name>.css` | One part each, imported when an app uses it: `shell`, `phone`, `density`, `motion`, `hues`, `paper`, `empty`, `parts`, `reading`, `print`, `signin` and `ai` |

## The submodule

**Apps: do not `npm ci` inside the submodule.** The apps (Drift, Harbour, Lighthouse, Reel and Yard, as a git submodule) import Frameer as source. An install inside the submodule gives it a `node_modules` with a second copy of `@tanstack/react-router` (and React), which the bundler picks for Frameer's files: two routers, two router contexts, and links or hooks that fail at run time. Run checks in a separate Frameer checkout, or, if an app must install there, dedupe (`resolve.dedupe: ['react', 'react-dom', '@tanstack/react-router']` in Vite) and remove that `node_modules` afterwards.
