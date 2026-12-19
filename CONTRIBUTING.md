# Contributing

Thank you for helping. Read [AGENTS.md](AGENTS.md) first: it has the layout and the rules, for people and coding agents alike. Security problems go through [SECURITY.md](SECURITY.md), not a public issue. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## What to work on

Pick an open issue, or open one to discuss a change first. Frameer holds only what more than one app needs. A part for one app belongs in that app.

## Setup

You need Node 22 or newer and Go (the version in `go/go.mod`; the toolchain downloads itself).

```sh
git clone https://github.com/jessevl/frameer.git
cd Frameer
npm ci
npm run check
```

To try a change in an app, commit it on a branch here and check out that commit in the app's submodule. Do not run `npm ci` inside the submodule; [docs/usage.md](docs/usage.md#the-submodule) says why.

## Generated files

- The paper grain in `src/styles/grain/` comes from `src/lib/grain.ts`: run `node --experimental-strip-types scripts/gen-grain.ts` after a change.
- The clay pictures have a recorded snapshot. After an intended change, run `npx vitest run src/clay -u` and look at the pictures with `scripts/house-pictures.ts`.

## Pull requests

- Keep one change per pull request and say what changed and why.
- Run `npm run check`. Add a screenshot in light and dark for a visual change.
- Update [docs/components.md](docs/components.md) or [docs/go-kit.md](docs/go-kit.md), and add a line to [CHANGELOG.md](CHANGELOG.md). Mark a change to the Go kit with *backend*, so an app knows to run its Go tests when it updates.
- Say clearly when an app must change something to update.

By contributing you agree that your work is licensed under [AGPL-3.0-only](LICENSE).
