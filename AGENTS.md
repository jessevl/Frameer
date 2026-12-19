# Rules for contributors and coding agents

These rules apply to people and to coding agents alike. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the pull request steps.

## Project

Frameer is the shared kit of a suite of self-hosted apps (Yard, Drift, Harbour, Lighthouse, Reel). It has two halves in one repository:

- **The UI kit** (`src/`, package `@frameer/ui`): React 19, TypeScript and Tailwind CSS 4. Components, hooks, stores, design tokens, icons, the app shell, the settings and sign-in kits and the clay pictures.
- **The Go kit** (`go/`, module `github.com/jessevl/frameer/go`): packages for the apps' PocketBase servers.

The apps include this repository as a git submodule and compile both halves from source, so a change here reaches every app at its next submodule bump. License: AGPL-3.0-only.

## Layout

| Path | What is there |
| --- | --- |
| `src/components/` | UI components; `ui/date` has the date pickers, `ui/ai` the AI mark |
| `src/shell/` | The app frame, rail, docked bar, panes, phone chrome, signed-out frame |
| `src/settings/`, `src/auth/` | The settings kit and the sign-in kit |
| `src/icons/` | Line icons, glass icons, app marks |
| `src/clay/`, `src/clay/house/` | Clay shapes for single pictures; the house and close-up engine |
| `src/hooks/`, `src/stores/`, `src/lib/` | Hooks, Zustand stores, helpers without React |
| `src/sw/`, `src/build/` | Service worker parts; Vite plugins |
| `src/styles/` | Design tokens and style sheets an app imports one by one |
| `go/` | The Go kit, one package per folder |
| `scripts/` | Generators and screenshot tools |
| `docs/` | [Component reference](docs/components.md), [Go kit](docs/go-kit.md) |

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the development dependencies. Never run it inside an app's submodule (see [docs/usage.md](docs/usage.md#the-submodule)). |
| `npm run check` | Everything that must pass: typecheck, ESLint, Vitest, knip and the Go checks |
| `npm run typecheck`, `lint`, `test`, `knip`, `check:go` | The parts of `npm run check` |
| `npm run build` | The package build in `dist/` |

## Rules for both halves

- **No app code.** Frameer never imports an app and never names an app's routes, stores or collections in its logic. What differs between apps is a prop, a slot or an option.
- **Exports are a contract.** Do not rename or remove an export, a prop, a CSS variable, a class an app uses, a stored format or an HTTP answer without a `CHANGELOG.md` entry that says what an app must change.
- **Stored and signed formats are pinned** by tests with recorded values (the sync clock, the sign-in token, sealed secrets). If such a test fails, the code is wrong, not the test.
- **New dependencies** need a reason in the pull request. The UI kit has two runtime dependencies on purpose.

## TypeScript and React

- Strict TypeScript: no `any`, no `@ts-ignore`. Named exports only.
- Style with the tokens in `src/styles/tokens.css`. No new hex colors, shadows or radii in components.
- Coral marks actions, the current item and selection, and nothing else. Color never carries a meaning alone.
- Use real `<button>` and `<a href>` elements and labelled inputs. Every icon-only button has an accessible name. Text contrast is at least 4.5:1 in both themes, and everything works from the keyboard.
- Controls are at least 44 px high on a phone. Motion stops with reduced motion.
- Only the runtime icon lookup may import `lucide-react`; every other icon is a line drawing from `src/icons/line`.
- `src/sw` runs in a service worker: no React and no DOM there.

## Go

- Code passes `gofmt`, `go vet` and staticcheck's unused-code check, and builds with `CGO_ENABLED=0`.
- Wrap errors with context. Never log a secret or a token.
- Use bound parameters in SQL.
- The Go and PocketBase versions are the ones the apps use; they change here first.

## Comments and docs

- Every file starts with a header: `@file`, `@description`, and `Used by` for shared modules.
- Comments say why, in the present tense. Delete a comment that repeats the code.
- No decision numbers, dates or history in code or docs. History is in git.
- Examples use neutral names and domains such as `example.com`.
- Write plain English in short sentences. Update `docs/` in the same change as the code.

## Tests

- New behavior has tests next to the code (`*.test.ts(x)`, `*_test.go`). Component tests run in jsdom with Testing Library and check accessibility with axe.
- Never skip, delete or weaken a test to make a change pass.

## Commits

- Branch from `main`: `feat/...`, `fix/...`, `docs/...`.
- Use Conventional Commits with the area as scope: `feat(shell): ...`, `fix(go/jobs): ...`.
- Every commit passes `npm run check`. Do not commit secrets, `dist/` or `node_modules/`.
