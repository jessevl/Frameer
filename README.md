<h1 align="center">Frameer</h1>

<p align="center"><b>The interface kit behind the Yard suite: one frame, one look.</b></p>

<p align="center">
  <a href="https://github.com/jessevl/frameer/actions/workflows/ci.yml"><img src="https://github.com/jessevl/frameer/actions/workflows/ci.yml/badge.svg" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-6F6A64" alt="License: AGPL-3.0"></a>
  <a href="https://github.com/jessevl/yard"><img src="https://img.shields.io/badge/part%20of-Yard%20suite-E8705F" alt="Part of the Yard suite"></a>
</p>

Frameer is the React and TypeScript framework every Yard suite app is built on. It gives [Yard](https://github.com/jessevl/yard), [Drift](https://github.com/jessevl/drift), [Harbour](https://github.com/jessevl/harbour), [Lighthouse](https://github.com/jessevl/lighthouse) and [Reel](https://github.com/jessevl/reel) the same app frame, the same components and the same look, so moving between them feels like one product.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/kit-dark.webp"><img src="docs/images/kit.webp" alt="The app frame, clay pictures, the suite marks and the design tokens in light and dark"></picture>

<a href="https://github.com/jessevl/yard"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/yard-dark.webp"><img src="docs/images/yard.webp" alt="Part of the Yard suite. Every app of Yard uses Frameer. Get Yard."></picture></a>

## What's inside

| | |
| --- | --- |
| **App frame** | The shell of every app: rail, sidebar, side panel, a docked bar on phones, the app switcher and the sign-in screens. |
| **Components** | Buttons, menus, sheets, tables, toasts, date and time pickers and more, each tested. |
| **Settings kit** | Rows, groups and pages for an app's settings. |
| **Design tokens** | Light and dark themes as CSS variables, with a Tailwind preset. |
| **Clay** | Isometric pictures from a scene model, for empty states and overviews. |
| **Suite marks** | Every app's mark, drawn by one generator at every size. |
| **Go kit** | The server parts the apps share: sign-in, jobs, rate limits, backups and the link with Yard. |

## Usage

The suite apps include Frameer as a git submodule and import it as `@frameer/ui`:

```sh
git submodule add https://github.com/jessevl/frameer frontend/frameer
```

Point the `@frameer/ui` alias at `frontend/frameer/src` in your Vite and TypeScript settings. Load the styles once, in the app's global CSS:

```css
@import "@frameer/ui/styles/tokens.css";
@import "@frameer/ui/styles/base.css";
```

Then use the frame and the components:

```tsx
import { AppFrame, Button, ThemeInitializer } from '@frameer/ui';

export function App() {
  return (
    <>
      <ThemeInitializer />
      <AppFrame rail={<Rail />} pane={<Tree />}>
        <Button variant="primary">New page</Button>
      </AppFrame>
    </>
  );
}
```

React 19 and Tailwind CSS are peer dependencies. [docs/usage.md](docs/usage.md) lists every entry point.

## Not supported

- **A stable public API.** Frameer follows what the suite needs. Pin a commit if you build on it.

## Documentation

- [Usage](docs/usage.md): entry points, and working with the submodule
- [Components](docs/components.md): every component, kit, hook and store
- [Go kit](docs/go-kit.md): the Go packages the servers share

## Contributing

React 19, TypeScript and Tailwind CSS, tested with Vitest. Run `npm run typecheck`, `npm run lint` and `npm test` before every commit. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started, or [AGENTS.md](AGENTS.md) if you work with a coding agent.

## License

[AGPL-3.0](LICENSE). The repository holds no files from others; a few custom-icon features use [Lucide](https://lucide.dev) (ISC) from npm. Report security issues privately through GitHub's *Report a vulnerability* ([SECURITY.md](SECURITY.md)).
