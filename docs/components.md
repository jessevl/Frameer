# Component reference

What each part of Frameer does and the props that matter. The types in the source are complete; this page is the overview. Import from `@frameer/ui` as a package, or from `@frameer/...` when the app includes Frameer as source (see [Development](usage.md#the-submodule)).

## Form Components
- Button, Input, Textarea, Toggle, Checkbox
- ColorPicker, EmojiPicker, IconPicker, Select

## Layout Components
- Card, Panel, Container, Sidebar, Header
- Modal, ModalFooter, Divider, Stack, FlexGroup
- MobileSheet, HorizontalScrollContainer
- AdaptiveDialog (a Modal on the desktop, a sheet below 768 px, same props)

## Side panels

`PropertyGrid` is a grid of a label column and two value columns; the label column is as wide as the longest label up to `labelMax` (default 10 rem), and a longer label wraps; `PropertyRow` lays itself across it (`children` over both value columns, or `children` and `second` side by side). Outside a grid it is a flex row, the label left and the value right. `icon` takes a node and `line` a Drift line icon (drawn static); `tone` colors it: `accent` (coral, the default) or `grey`, for apps where coral marks actions only. With `onClick` the whole row is one button, so keep its children plain text. `PanelSection` is a region under a kicker, and `AddChip` is the dashed "Add ..." button at the foot of a list.

## Dialogs

`Modal` follows the keyboard rules of a dialog: Escape closes the top dialog only, focus moves in when it opens (to the element marked `data-autofocus`, else the first control), Tab and Shift+Tab stay inside, and focus returns to what had it. `ConfirmModal` (with `useConfirmStore`) takes children, or `requestConfirm({ children })`, that name what is lost.

## Display Components
- Badge, Popover, ColorDot, EmptyState
- ContextMenu, Dropdown

## Menus

`useContextMenu(items, { label })` gives a row or card its context menu and returns `{ triggerProps, open(anchor), close, isOpen, menu }`:

- spread `triggerProps` on the row: a right click, a 500 ms long press on touch (the click after it is swallowed), and the Menu key or Shift+F10 open the menu; text fields keep the browser's own menu;
- call `open(element)` from a `…` button, render `menu` anywhere, and use `isOpen` to draw the row's ring;
- `items` is a function, read on every render while the menu is open; a menu with no items does not open.

The menu opens at the pointer or under the element (a sheet on a phone), moves the focus to its first item, and works like a native menu: Arrow up and down wrap, Home and End, Right opens a submenu and Left closes it, Enter and Space choose, a typed letter jumps, Escape closes it and returns the focus. A `ContextMenuItem` takes `hint` (the shortcut, right-aligned), `heading` (a quiet label above a group), `checked` (`menuitemradio`; with `checkbox`, `menuitemcheckbox`), `keepOpen`, `divider`, `variant: 'danger'`, `children` (a submenu), `quick` and `toggled`. `<ContextMenu items>` wraps children in the same menu, and `ContextMenuContent` is the list on its own.

## Date and time pickers

From `@frameer/components/ui/date` (also in `@frameer/components`). They work in wall values only, `IsoDate` (`YYYY-MM-DD`) and `WallTime` (`HH:MM`, 24 h), use no date library, and never read the clock: the app passes `today` in its own time zone.

| Component | What it is |
| --- | --- |
| `CalendarGrid` | A month grid (`role="grid"`): today ringed, the chosen day filled, a `range` tinted, `marked` days dotted; the month title opens a year list; arrows, Page Up and Down (Shift for a year), Home and End; `min`, `max`, `weekStartsOn` (Monday by default) |
| `DateField` | A field reading "Tue 10 Nov" (with the year when it is not this year) that opens the grid in a popover, a sheet on a phone; `quick` adds Today, Tomorrow and Next Monday, `clearable` adds Clear |
| `TimeField` | A text field that takes "830", "8:30", "8.30" or "8pm" and settles on blur to `08:30`; a list of `step` minutes opens below, and with `from` each step shows its length ("09:30 · 1 h 30"); an unreadable value says so under the field |
| `TimeRangeFields` | From and To; moving From moves To by the same length, To never ends before From |
| `DateRangeFields` | From and To dates sharing one grid that shows the range; moving From keeps the length |
| `DateTimeField` | A day and a time as one control, with an optional `min` moment |

Fields are 36 px with 14 px text (44 px and 16 px on a phone). Popovers and the time list are marked `data-floating-panel`, and Escape closes only them, not the panel that hosts the field. `FloatingSurface` is the shared shell (placement, phone sheet, outside press, Escape).

## Settings kit

`@frameer/ui/settings` (in an app, `@frameer/settings`) is what every suite app's Settings is built from, so the same kind of setting looks and works the same everywhere. Settings is a section of the shell with its own pane, not a dialog; the app keeps its pages, its groups and its searchable entries as data, and the pages themselves stay in the app. Rules: icons tell pages and rows apart, never colour (one neutral tile, `--paper-3` and `--ink-2`); coral is for a switch that is on, the Save button and selection only; a choice saves as it is made and only typed text has a Save button; the row's value says what is set, with no explanatory paragraphs (a sentence stays only where it keeps data safe or says what a destructive action does); on a phone every control is at least 44 px tall and a page sits 12 px from the sides.

| Part | What it is |
| --- | --- |
| `SettingsPageFrame` | `{ title, description, line, wide?, titleId? }`: the page's 44 px icon tile, its 22 px title (hidden below 768 px, where the phone's large title names it) and one line, in a 680 px column (`wide`: 1160 px) |
| `Group`, `GroupTitle` | A card of rows with an optional small heading (`action` on its right) and one line under it (`foot`) |
| `Row` | 52 px: an icon tile (`line`) or `lead`, the name, `hint`, the `value` on the right, a chevron. `children` open in place (`open`, `onOpenChange`); `control` holds a control (`stack` puts it under the name on a phone); `href` (with `external` for a new tab) or `onClick`; `danger`, `off`, `name` (its accessible name, the words then describe it) |
| `Switch`, `SwitchRow` | On or off, saved as it flips; a 44 px target |
| `SegmentedRow` | Two to five exclusive choices (Frameer's `Segmented`), under the name on a phone |
| `SelectRow` | One of a longer list (Frameer's `Select`) |
| `ChoiceRows` | One of a few choices that each need a line: a radio group of rows, the chosen one ticked |
| `StepperRow` | A whole number in a small range: − and + either side of the value (`unit`), never past `min` or `max` |
| `SliderRow` | A value on a scale, said in words (`format`) |
| `TextRow` | Typed text: the saved value on the row, a field and Save when opened; `validate`, a refused save says why under the field; `useUnsaved` and `dirtyKey` hold the app's navigation blocker while it is changed |
| `StatusRow` | A state in words with its dot (`StatusWord`), and a quiet action (Test) |
| `DangerZone`, `DangerRow`, `DangerConfirm` | The last group of a page: rows in the red ink that open to the consequence, the confirming fields and a red-ink button (never a red fill) |
| `StatsGroup`, `StatTiles`, `StatTile`, `Sparkline`, `StatBars` | Statistics: a heading with a range choice, tiles (icon, the number large, a line, a sparkline), and quantities as one-hue bars with their numbers; every number in words, the marks one neutral hue; a sparkline names its range and shows each point on hover |
| `SettingsNav`, `PhoneSettingsList`, `SettingsSearchBox` | `{ groups, entries, labels, href, badges? }`: the pane's list (kickers, plain icons, the current page in Drift's current-row look) and the phone's list (cards of rows); while the search box has text the matching settings replace the pages. `badges` puts a number beside a page (`{ count, label }`, a neutral pill, none at 0; Reel's Health) |
| `searchSettings`, `visibleGroups`, `settingsLabels` | The model: pages (`SettingsPageDef`: id, label, description, line, `only`), groups and `SettingEntry` (label, keywords) |
| `ThemeCards`, `DensityCards`, `DensityCard` | The Appearance pictures: three theme cards with live previews and two density cards, pressed buttons with the coral selection ring |
| `AppearanceSettings` | `{ theme, onTheme, density?, onDensity?, eink?, children? }`: the whole Appearance page body, the theme cards, the density cards when the app has a density, then the app's own groups (Drift's sidebar Recent items) |
| `Note`, `IconTile` | A quiet line for loading and failures; the neutral tile |
| `ROW_BUTTON`, `SAVE_BUTTON`, `DANGER_BUTTON`, `FIELD` | The classes of a row's pill button, the coral Save, the red-ink button and a field in an opened row (44 px on a phone) |
| `createUnsavedText(() => blocker)` | Binds the app's navigation blocker (`{ setDirty, clearDirty }`) into the `useUnsavedText(key, dirty)` hook its pages call |


## Sign-in kit

`@frameer/ui/auth` (in an app, `@frameer/auth`) is the browser's half of signing in to a suite app, so every app signs in through Yard the same way. Each app keeps its own storage keys (passed in). The buttons and strips of a managed sign-in page (`ContinueWithYard`, `ManagedByYard`, `LockedRow`) are shell parts.

| Part | What it is |
| --- | --- |
| `createYardSignIn({ key, returnKey?, refusePaths? })` | The "Continue with Yard" flow (OpenID Connect implicit flow) bound to the app's sessionStorage keys: `startYardSignIn(yardUrl, clientId, returnTo?)` saves `state`, `nonce` and where to return under `key` and goes to Yard's `/authorize`; `takeYardStart(state)` checks the state and gives the nonce and return path once; `safeReturnPath` keeps only a same-origin path that is not the callback nor one of `refusePaths` (Reel: `['/login', '/claim/']`). With `returnKey`, `rememberReturn(path)` (the signed-in guard), `recallReturn()` and `takeReturn()` keep the page a signed-out visit started from, and a start returns there by default; without it a start returns to the page it was called on and those three do nothing |
| `readYardCallback()`, `authorizeUrl(...)`, `YARD_CALLBACK_PATH` | The callback's fragment (id token, state, error), cleared from the address bar and the same answer again under StrictMode; the `/authorize` address; `/suite/callback` |
| `YardCallback` | `{ flow, signIn, yard, frame? \| brand?, backTo?, errorMessage? }`: the `/suite/callback` page. It posts the token once through `signIn(idToken, nonce)`, forgets the remembered page and lands where the person started; a failure says why, with "Try again with Yard" when `yard.managed`, else "Back to sign in" to `backTo` (`/`). `frame` is the app's signed-out frame (`{ title, children }`); without it Frameer's `AuthShell` with `brand`. `errorMessage` turns a refused sign-in into words (default: the error's message, else "Sign-in with Yard failed.") |
| `lookupClaim(secret)`, `acceptClaim(secret, password?)` | The claim link's two public calls (`/api/claim/{secret}`, `/accept`), uncached and without a referrer; answers `ok`, `dead` (404), `invalid` (400) or `error` |
| `createKeepSignedInStore(BaseAuthStore, key)` | PocketBase's auth store with "Keep me signed in", for `new PocketBase(url, store)`: localStorage when kept, sessionStorage when not (`store.setKeepSignedIn(keep)` before signing in), memory when storage is blocked; reads a session PocketBase's own `LocalAuthStore` saved under the same key and follows a sign-out in another tab. The app passes PocketBase's `BaseAuthStore` class, so Frameer does not depend on the `pocketbase` SDK |

## Typography
- H1, H2, H3, H4, Text, Label

## Feedback
- Toast (with toastSuccess, toastError, etc.). The timer pauses while the pointer or the focus is on a toast. `toastWithAction(message, { label, onClick }, { duration, countdown, variant })` shows an action with the seconds left beside it; `variant: 'pill'` is the dark pill.
- ErrorBanner, StatusBanner
- SmartEmptyState

## Parts

- **`StageStatus`** (`@frameer/shell`; `{ parts, children?, trailing?, label?, testId? }`): the status line at the foot of a stage, dot-separated, one polite live region; `StageStatusButton` sits among the parts.
- **`SaveIndicator`** (`{ status: 'idle' | 'saving' | 'saved' | 'failed', idle?: 'hidden' | 'saved', variant?: 'dot' | 'check', labels?, problem? }`): the quiet save state, which keeps its place.
- **`createWhatsNew`** (`lib/whatsNew`; `{ seenKey, version, notes }`, notes as base64) and **`WhatsNewCard`** (`{ source, appName, picture?, onSeen? }`). The app reads its own `import.meta.env` values.
- **`PictureBox`** (`as="div" | "span"`) and **`lazyPicture`** (`@frameer/clay/PictureBox`), and **`fit`** (`outlineOf`, `fitTo`, `fitBox`).
- **`AuthShell`** (`@frameer/shell`; `variant: 'split' | 'window' | 'card'`, `brand`, `status`, `title`, `subtitle`, `footnote`, `art`, `wide`, `bare`: a `card` with `bare` renders the children directly in the frame), with `ServerStatusChip`, `FormError` (no outer margin: pass `className="mb-4"`) and `AuthArt` (`tiles`, `caption`, `tilesAbove`). `ShortcutSheet` takes a `header` slot; chrome icons take `role` and `aria-label`; `PictureBox` passes `data-*` through; `lazyPicture(load, 'Name')` maps a named export with its props inferred. `shell/parts` also exports `StageStatus`, `StageStatusButton`, `AuthShell`, `FormError`, `ServerStatusChip` and `AuthArt`. Import `styles/signin.css` for the art's motion.
- **`createShortcuts(keymap, options?)`** (`lib/shortcuts`): the keymap as data, `resolve`, a handler registry, `useShortcut` and the one `useListener`; **`ShortcutList`** and **`ShortcutSheet`** (`rows` from `shortcutRows(keymap)`; a row's `keys` are a sequence, `['g', 'e']`, and an array inside it is a combination, `[['Ctrl', 'K']]`). Generic over the app's scopes; the keymap stays in the app.
- **Build.** `lazyLucideCatalogue()` (`./build`, a Vite plugin for production builds) keeps the Lucide catalogue out of the entry chunk and fails the build if Frameer's import moved.
- **Chrome glyphs.** `ChromeIcon` knows `logOut`, `panelRight`, `copy`, `numberedList`, `redo`, `heading`, `indentMore`, `indentLess` and `clearFormatting`. `chromeGlyphs` (`@frameer/icons`) is the same set, and `check`, `close` and `chevronLeft`, as named components: pass it as `icons` to `ChromeIconsProvider`, or draw one directly.
- **Drift line icons.** `LineIcon` (`@frameer/icons/LineIcon`) draws one of 265 drawings by name (`allLineNames()` in `icons/line` lists them): grey outlines on a 24-unit grid, 1.7 line at 24 px and below and 1.5 above, round caps and joins, an occluding `--icon-bg` fill and a faint tint, each with a named moving part whose hover and focus gesture is in `styles/motion.css` (off with reduced motion). The drawings live in `src/icons/line/` by group (core, actions, arrows, marks, text, things, layout, photo); an app adds the drawings only it needs with `registerLineIcons`, which refuses a name the set already draws (a type error, and a throw when the module loads), so an app never silently replaces the drawing Frameer's chrome uses: a generic drawing belongs in the set, once. `inherit` takes the button's text color; `on` shows a stateful drawing's fill (a starred star). Every chrome icon (`ChromeIcon`, `common/Icons`, `chromeGlyphs`, `ThemeChoice`, the empty states) is a line drawing by default, and `lineChrome(name)` turns any drawing into a chrome icon component. Lucide is drawn only by a runtime name, for a user's custom icon (`LucideIcon`, `IconPicker`, `GlassIcon`'s mark, through the lazy catalogue); `src/icons/lineSet.test.tsx` fails if any other Frameer file imports `lucide-react` or the catalogue.
- **App marks.** `icons/appMark` holds the recipe the suite's marks share: `MARK_CREAM`, `MARK_CORAL`, `coralGradient(id)`, `coralFront(p)` (the card's glass in coral, highlights softened), `homeTile(p, 'backdrop' | 'maskable')` and `monoFrame(ink, width)`. Each app keeps only its glyph, its sheets and its pixel drawing.

## AI mark

Every piece of machine-written text in the suite (from the Compass companion service) wears the AI mark, so a person always knows what the machine wrote and what a person wrote. Import `@frameer/ui/styles/ai.css` beside `tokens.css`; the components are in `@frameer/components/ui` (`components/ui/ai`).

**Rules**

- **Three signs, always together, never colour alone:** the spark (`AiSpark`), the `--ai-fill` tint as a **fill** (never a coloured edge on one side), and a short label the app passes: "AI summary", "In short, by AI", "Gist by AI", "Translated by AI", "Looks like". The accessible name adds "written by AI" when the label does not say AI itself (`aiName`).
- **Machine text is set in the sans** (`--font-sans`), even where the author's text is in the reading serif. It never wears the author's typeface.
- **The spark and label open the sheet** (`AiSheet`; a popover on a desktop, a sheet from the bottom below 768 px): "Written on your server by {model} from {source}. It can be wrong." and the app's actions ("Read the story", "Show original", "Hide AI summaries"). Inside a row that is itself a link, pass `about={false}`: the mark is plain text there, and the sheet is on the opened item.
- **After the plain content, quietly.** Machine text fades in when it arrives (not with reduced motion or e-ink). Background work shows nothing until it is ready: no skeletons. `state="loading"` and `AiStreamingText` only for text the person asked for.
- **Taken is theirs.** A suggestion the person accepts (a name, an event) loses the mark; at most a `ProvenanceLine` says where it came from, with no spark and no tint.
- **Few words.** Icon buttons with tooltips in `tools`, words only in the sheet's actions and on `AiChip` suggestions.
- **Themes.** `--ai` (the spark and label), `--ai-fill`, `--ai-line` are in `tokens.css` for light (`#4E55AE` on `#EDEEF8`, 5.6:1; 6.5:1 on paper), dark (`#AAB0F0` on `#1E1F31`, 7.9:1); e-ink (`.theme-eink`: ink on paper) is in `ai.css`, because the apps allow no theme variants in `tokens.css`. In e-ink the tint becomes a dashed outline all round, so the mark reads in greyscale.

| Component | Props |
| --- | --- |
| `AiBlock` | `label`, `children`, `model?`, `source?`, `note?` (replaces the sentence), `actions?: { label, onSelect?, href?, icon? }[]`, `state?: 'ready' \| 'loading'`, `loadingText?` ("Writing…"), `tools?` (icon buttons in the label row), `footer?` (`AiChip`s), `about?` (default true), `className?`, `id?`, `testId?`. A `role="note"` named "{label}, written by AI". |
| `AiInline` | `children`, `label?` ("AI"), `lines?` (clamp), `about?`, `as?: 'p' \| 'div' \| 'span'`, and the provenance props. The one-line dek under a headline. |
| `AiChip` | `children`, `onClick?`, `disabled?`, `title?`. A suggestion to take, named "…, suggested by AI". |
| `AiCite` | `children`, `href?` or `onClick?`, `title?` (the full source, the tooltip and name). A cited story inside machine text. |
| `AiStreamingText` | `text` (so far), `done?`, `as?`, `className?`. Each new piece fades in, no caret; a text that does not extend the last shows whole; `aria-busy` until `done`. `useCalmMotion()` is true with reduced motion or e-ink. |
| `AiSheet` | `anchor`, `label`, `onClose`, `returnFocus?`, and the provenance props; `AiBlock` and `AiInline` open it themselves. |
| `ProvenanceLine` | `children` ("From a mail from De Rozenhoek school"), `icon?`, `href?` or `onOpen?`, `className?`, `testId?`. |
| `AiSpark` | `size?` (14), `label?` (decorative without), `className?`. |

`scripts/ai-mark-shots.ts` draws the examples (`components/ui/ai/AiMark.examples.tsx`: a list row's dek, a story's summary, Today's "In short" with cited stories, a streamed thread gist, a translation being written, a file's "Looks like" with rename chips, an event taken from a mail) in Chromium, light, dark and e-ink, at desktop and phone width.

## Shared app parts

Parts that more than one app needs. Where the apps differ, there is an option.

- **Sync clock** (`lib/hlc`): `HybridLogicalClock` (`tick`, `receive`, `now`, `restore`, `export`), `HLCTimestamp`, `compareHLC`, `isHLCGreater`, `maxHLC`, `serializeHLC` and `deserializeHLC` (the wire form `ts:counter:node`, 15 and 6 digits zero-padded), `deviceNodeId(storageKey)` and `deviceClock(storageKey)` (the app's module-wide clock: `get`, `tick`, `receive`). The wire form and the order are a contract with stored and queued changes; `hlc.test.ts` pins them with recorded outputs. Field merging stays in the app.
- **Service worker** (`@frameer/ui/sw`, `@frameer/sw` in an app): `manifestEntries(self.__WB_MANIFEST)`, `revisionOf`, `precacheShell(entries, { cache, prefix, reuse? })` (`reuse`: copy files an earlier shell bucket holds, by revision; Harbour), `deleteStaleCaches(families, retired?)`, `serveShell(request, shell, index?)`, `serveStatic(event, request, { shell, assets? })` (`assets`: keep hashed build files that were not precached; Drift), `networkFirst(event, request, devCache)`, `cacheable`, `isHashedAsset`, `isSkipWaiting`, `SW_MATCH`. The worker's routes, its own buckets and push stay in the app; add Frameer's `src/sw/index.ts` to the worker's tsconfig.
- **Entry bundle guard** (`@frameer/ui/build`): `entryBundleGuard({ entry, forbidden, name?, mainEntry?, missingMessage?, reachedMessage? })` fails a production build when an entry's static imports (a public page) reach a forbidden module; `findForbidden(chunks, entry, forbidden)` is the pure walk.
- **Picture helpers** (`@frameer/ui/clay`): shapes (`cone`, `circleYPoints`/`circleXPoints`, `circleYPath`/`circleXPath`, `circleY`/`circleX` filled, all with the step a parameter, 32 points by default; `extrude`, `rounded`, `rect`, `rectAt`, `roof`, `sub`), small drawings (`dot`, `flame` with `flat`, `steam` with `hideWhenStill`, `dusk` with `nightAlpha`, `lateOf`, `FlatClay` and `clayFor` for a shadowless clay) and the hues in a picture (`clayHue(name, pal, flat?)` from the table, `clayHuesFrom(read, pal)` from the tokens, `clayHueTone`, `ClayHue`). `pictureKit.test.ts` pins them call by call on a recording canvas (`src/test/recordingCanvas.ts`).
- **Appearance and the navigation blocker**: `AppearanceSettings` (settings kit) and `useNavigationBlockerStore` (stores).

## Menus, avatars, segmented control and styles

- **Context menu items** take `line` (one of the suite's line icons) and `choices`: a compact row of round options, either color swatches or avatars, one choice (`menuitemradio`) or several (`menuitemcheckbox`). The chosen option has a coral ring. Several choices keep the menu open; Up and Down treat the row as one stop, Left and Right move between options. Each option has a name and a tooltip.
- **`Avatar`** (`{ name, hue?, src?, size?, initials?, ringed?, label? }`) and **`AvatarStack`** (`{ people, label, max? }`). The app picks each person's `HueName`.
- **`Segmented`** (`{ label, options: { id, label, line?, icon? }[], value, onChange, iconOnly? }`) and **`ThemeChoice`** (`{ value, onChange, iconOnly? }`).
- **Styles.** Import what the app uses: `@frameer/ui/styles/motion.css`, `density.css`, `hues.css`, `paper.css`, `shell.css`, `print.css`, `reading.css`. `lib/hues` has the ten hues as a table of numbers (`HUES`, light and dark, mirrored by `hues.css` and tested against it), `HueName`, `hueVar`, `hueChipStyle`, `HUE_OPTIONS` (for `ColorPicker`), `toHue` (any stored colour, legacy name or hex, to the nearest hue), `hueAt`, `nextHue`, `strokeOf` and `contrastRatio`; `lib/paper` has `paperWash`, `grainField`, `grainPixels` and `usePaper` (which only sets the hour's wash). The grain is four static PNG tiles in `styles/grain/`, made by `node --experimental-strip-types scripts/gen-grain.ts` from `lib/grain.ts` (`grain.test.ts` fails until you rerun it after a change); `paper.css` picks them by screen density, so no script runs for the grain.

## Shell parts

The rail, bars, panes and phone chrome of Drift, Harbour, Yard and Lighthouse, as generic parts in `@frameer/shell` (import from `@frameer/shell/<File>`). Sections, crumbs, routes, marks, sync objects, pane contents and the app's own stores stay in the app, as props and slots. The coral rules are the app's too: it decides which tools carry `primary` or `text`. Needs `@tanstack/react-router`; the phone parts need `@frameer/ui/styles/phone.css` and `shell.css`.

- **`AppFrame`** (`{ rail, pane?, paneHeading?, paneState?, paneLabel?, floating?, children, className?, testId? }`): the desktop frame every suite app uses. The rail stands on the canvas; one card holds the docked pane (230 px, an `aside` named `paneLabel`, default "Sidebar") as its first column, then a positioned box with the stage: the app's `main`, its `SidePanel` and its `DockedBar`, which spans the stage and the panel. A pane that does not dock floats over the stage (`FloatingPane`, with `floating` as its options). `paneHeading` (usually **`PaneHeading`** `{ title, actions? }`: the section's name as an `h2`, then the pane's actions) is a row with the bar's height, colour and hairline at the top of the pane, docked or floating, so the bar reads as one line across the card; the pane's content draws no heading, and the app leaves the section out of its breadcrumb while `paneState.docked` (the pane's half already names it). `FRAME_PANE_HEAD` is that row's class, for an app that draws its own grid. The frame sets `--rail-surface: var(--canvas)`. `FRAME_CARD` is the card's border, radius and shadow. Phones keep their own shell.
- **`Rail`** (`{ mark, markLabel, markHref?, onMark?, sections: RailSection[], activeId, leading?, between?, footer?, hover?, hoverScope?, renderSection? }`) and `RailLink` for a footer link drawn like a section. `RailSection` is `{ id, label, line, to? | onSelect?, title? }`. The rail's icons occlude with `--rail-surface` (paper when unset).
- **`usePane(controls, { forceFloating?, none? })`** takes the app's flags and actions (`PaneControls`: `collapsed`, `open`, `setOpen`, `toggleCollapsed`, `toggleOpen`, `openOnHover`, `closeOnLeave`) and returns `PaneState` (`docked`, `floating`, `open`, `forced`, `none`, `toggle`, `close`, `hover`). The app wraps it in its own `usePane()`, or skips the wrapper with `usePaneFromStore(useStore, { collapsed: 'paneCollapsed', open: 'paneOpen', setOpen: ..., toggleCollapsed: ..., toggleOpen: ..., openOnHover: ..., closeOnLeave: ... }, options?)`, which reads each key from a zustand store. **`FloatingPane`** (`{ pane, children, testId?, ignore?, stopEscape?, followSelector?, className? }`) is the card that slides over the stage, from 62 px: the left edge of AppFrame's card.
- **`DockedBar`** (`{ crumbs, middle?, trailing?, testId?, stopAtPanel?, data-*, panel?: { open, toggle, heading?, slide?, wide? } }`), **`PillHeader`** (`{ crumbs: Crumb[] (label: ReactNode), bar?, stretch?, onBack?, titleId?, renderCrumb?, renderSeparator?, trailing? }`), **`BarTools`** (`{ leading?, trailing?, panelToggle?, divider? }`) and **`PanelToggle`** (`{ open, onToggle, icon? }`).
- **Stage tools:** `StageToolsProvider`, `useStageTools(tools | null)`, `useRegisteredStageTools`, `StageToolsContext` and `useStageToolsRegistry` (the tools and their setter, for a test or a shell with its own provider), the `StageTool` type (icon-only buttons, pills, a coral add button with a split, a slider, `section` switches, `phoneSwitch`, `node`) and `anchorOf`. **`PhoneViewSwitch`** draws the `phoneSwitch` tools under a phone header.
- **`SidePanel`** (`{ open, onClose, enabled?, empty?, label?, ariaLabel?, testId?, leavingTestId?, ownHeader?, padded?, scrollContainer?, children?, heading?, phone?: 'full' | 'sheet', requireContent?, slide?, floating?, overlayBelow?, ignore?, paper?, wide? }`), **`PanelContent`** (`{ title, onClose?, onBack?, wide?, children }`, portalled into the panel), `StageCrumb`, `SidePanelHeading`, `PanelHeading`, `PanelSlide`, `usePanelWidth`, `usePanelOverlay`, `PANEL_OVERLAY_BELOW` and the store `useStageStore` (`crumb`, `panelTitle`, ...). The panel has no tabs: one scroll under a heading in the docked bar; 340 px, 480 px while a form is open. Below `overlayBelow` (default 1024 px of window) the panel does not dock: it floats over the stage with a scrim, draws its own heading and closes on Escape and on the scrim (`floating` keeps the app's own placement). Pass the same `overlayBelow` to `DockedBar`'s `panel`, so the bar spans the window and draws no panel half; `0` keeps the panel docked at every width. An app's own panel toggle should stay reachable while the panel is open below that width (the panel covers the bar's tools). `DockedBar`'s crumbs keep 9 rem and clip; `BarTools` shrinks and scrolls sideways before it can run over the panel half.
- **`Spinner`** (`{ size?, label?, className? }`) is the loading spinner, in ink (coral is for actions). The disabled `Button` is grey ink on a quiet fill; tinted toasts sit on an opaque paper surface with ink words. The `.touch-target` class (base.css) gives a small control a 44 px hit area on touch screens through an invisible `::after`; `Select`, `Checkbox` and the toast's dismiss button have it, and an app puts it on its own small links and on the label of a native checkbox.
- **The stack:** `usePanelStack(param?)` returns `{ stack, push, pop }`, held in the address (`?edit=a,b`), so a link, a reload and the browser's Back restore it. Routes keep the parameter with `panelSearch`.
- **`stageScroll`** and **`STAGE_SCROLL`** go on a view's own scroll container so it scrolls under the docked bar; `scrollStageToTop`.
- **Phone:** `PhoneHeader` (`{ title, subtitle?, onSubtitle?, subtitleLabel?, subtitleTestId?, scrollers?, leading?, back?, actions?, tools?, center?, compact?, largeTitle?, decorative?, headingId?, scrollKey? }`) with the large title that collapses as the list scrolls (`--title-p`), `PhoneTool` for the tools pill (`onClick(event)`, forwarded ref), **`PhoneTabBar`** (`{ tabs: PhoneTab[], activeId, create?, createAt?, onNavigate?, onActiveTap?, hideOnKeyboard?, bottomInset? }`), and `collapseProgress`, `useLargeTitleScroll`.

## Clay engine (house and close-up pictures)

`@frameer/ui/clay/house` (`@frameer/clay/house` in an app) draws the suite's clay pictures from plain data: a cut-away house, or a close-up of a few things. Single small pictures can use the lighter clay kit (`@frameer/ui/clay`).

- **Three layers.** The engine (`Stage`: projection, rounded prisms and boxes, cones, soft shadows, lights held in their room, halos, surfaces that give their own light, a back-to-front queue, anchors; the light pass `grade` and the `grain`; the style layer), the object library (`objects`: lamps, people, plants, seating, tables, rugs, wall pieces and windows, screens and speakers, kitchen, beds and storage, bathroom, laundry, stairs, the plant room, outdoor things, containers, primitives) and scenes, which stay in the app.
- **A scene is data.** `ClayScene` is `{ house: HouseScene }` or `{ closeup: CloseupScene }`. A house has `floors` of rooms (`{ id, x, y, w, d, floor: 'wood' | 'tile' | 'bath' | 'concrete', wall?, gapX?, gapY?, tall?, walls?: Item[], items?: Item[], marks? }`) and cut `front` edges (wall, glass, door), and takes `show`, `only` (one room alone), `plot` (lawn, drive, deck, stones, items behind and in front), `step` (stacked floors), `selected`, `handles`, `grid` and `candles`. An `Item` is `{ kind, ...props }` with its place (scene units; back walls at x = 0 and y = 0) and live state: `light: { level, color? }` on lamps, `state` on screens, the wall box and the car, `people` and `sleepers`, `playing`, `running`, `lit`, `level`, `soc`, `heat`. Things on a surface go in its `on` and stand on its top. `ITEM_KINDS` lists the kinds.
- **Outlines and openings.** A room may have an `outline` (any number of corners: an L, a U, an angled wall); a floor with outline rooms or `openings` is drawn from the outlines: a wall two rooms share is a low cut partition drawn once, an outside wall facing away is full height unless part of the floor lies behind it, one facing the viewer is low, and `openings` (`{ a, b, kind: 'door' | 'window' | 'glass' | 'passage', sill?, head?, style?: 'hinged' | 'sliding' | 'double', hinge?, side?, col? }`, two points on a wall) are cut into them: a lintel and a closed leaf in a tall wall, a swing arc or a sliding track on the floor, a sill and glass for a window. The plinth and the shadow follow the rooms.
- **Turning things.** Any item takes `turn` (degrees, clockwise as the plan is drawn) about its middle; a quarter turn keeps boxes on the axes, any other angle draws them as prisms; things on it turn with it. `moved: { x, y, turn }` draws an item turned about the origin and shifted, which hangs a back-wall piece (made for the wall y = 0) on any wall. `Stage.turned` and `Stage.moved` do the same for a scene's own drawing.
- **Close-up mode** drops walls, floors and the plinth: things float above a soft shadow or stand on a `slab` (paving `joints`, a lawn `patch`, a lower `ground`), and wall pieces hang in the air without a wall shadow. A close-up may add its own drawing in code (`draw: (st) => outline | null`), the way an app adds objects only it needs.
- **One style setting.** `style` is one of `STYLE_NAMES` (A `rich`, B `clay`, C `birch`, D `stone`, E `lantern`, F `blush`, G `half`, H `stoneclay`, I `clayoak`); G (`DEFAULT_STYLE`) is the default. A style remaps every hex colour through a ramp, keeps chosen materials' colour, never touches `PROTECTED` colours, and sets edges, rounding, shadow softness, plain floors, clutter, grain, lamp tint and the night's light.
- **Drawing.** `drawScene(scene, { style?, time?: 'day' | 'dusk' | 'night' (`timeOfDay(hour)` picks it), dark?, palette?, s? | fit?: { w, h }, pad?, dpr?, t?, canvas? })` returns `{ canvas, w, h, s, marks }`: the canvas in device pixels and where named things are (`room:<id>`, `floor:<id>`, `selEx`, `selNx` and each scene's `marks`), for callouts. Coral comes from the theme's palette, the dark theme dims the light, dusk and night run the light pass so each lamp keeps its colour.
- **`HousePicture`** (`{ scene, style?, time?, pad?, live?, className?, onMarks? }`) draws a scene fitted in its box on `ClayCanvas`, in the theme of where it is, again when the scene or the size changes; `live` keeps the frame loop for a scene that moves. Wrap it in a `PictureBox` with a `label` when it stands for a screen.
- **Examples** (`clay/house/examples`): a three-floor family home with its garden and four moments of live state (`homeScene('evening' | 'cooking' | 'night' | 'plain', { show, only, plot, ... })`), the car, battery and heat scenes and tray pieces (`carScene`, `batteryScene`, `heatScene`, `trayScene`), a desk (`deskScene({ due, done, lamp, parcel })`) and a container yard (`yardScene({ apps, crate })`). The tests draw them on a recording canvas and compare fingerprints with a snapshot.
- **Seeing a change.** `node --experimental-strip-types scripts/house-pictures.ts --out <dir> [--ref <dir>] [names...]` draws the examples in Chromium (Playwright from the host app, `FRAMEER_HOST_MODULES` if it is not one level up) and compares them with reference PNGs of the same names.

## Hooks

- `useIsMobile()` - Mobile viewport detection
- `useIsTablet()` - Tablet viewport detection
- `useIsDesktop()` - Desktop viewport detection
- `useMediaQuery(query)` - Custom media query hook
- `useClickOutside(refs)` - Click outside detection
- `useLongPress(options)` - Long press gesture
- `useContextMenu(items, options)` - A context menu on any element (see Menus)
- `usePhoneWidth()` - True below 768 px, where menus and pickers open as sheets
- `useAutoSave(callback, deps, delay)` - Debounced autosave

## Stores

- `useSettingsStore` - Theme, accent color, and app settings
- `useConfirmStore` - Confirmation modal state
- `useNavigationBlockerStore` - The unsaved-changes register (`setDirty(key, dirty)`, `clearDirty(key)`, `clearAllDirty()`, `isDirty`) the app's router blocker asks before leaving
