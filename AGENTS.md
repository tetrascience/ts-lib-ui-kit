# CLAUDE.md — ts-lib-ui-kit

React 19 + TypeScript UI component library (`@tetrascience-npm/tetrascience-react-ui`), also supported on React 18.2+ for consumers (see "React 18 support").
Built with Vite 7, Tailwind CSS 4, shadcn/ui, Storybook 10, Vitest, Yarn 4.

## Quick Commands

```bash
yarn dev               # Dev server (port 6006, alias for yarn storybook)
yarn build             # Production build (Vite library mode)
yarn lint              # ESLint (flat config, zero warnings)
yarn typecheck         # TypeScript type checking
yarn test              # Unit tests only (Vitest, jsdom)
yarn test:storybook    # Storybook play function tests (Playwright)
yarn test:all          # Both unit + storybook tests
yarn format            # Prettier
```

## Pre-commit Checks

Before committing, always run:

```bash
yarn format:check && yarn lint && yarn typecheck && yarn test:all
```

Husky + lint-staged runs `eslint --fix` then `prettier --write` on staged
`*.{js,jsx,ts,tsx}` files, and `prettier --write` on staged
`*.{json,css,scss,md,mdx,yml,yaml,html}` files. CI runs `yarn format:check`
before lint, so unformatted files fail the build. ESLint must run first: its
autofixes (import merging/ordering) are not Prettier-formatted.

## Project Structure

```
src/
├── components/
│   ├── ui/          # shadcn/ui primitives (radix-ui + CVA + Tailwind)
│   ├── composed/    # Multi-component compositions (AppHeader, Sidebar, etc.)
│   └── charts/      # 12 Plotly.js scientific visualizations:
│                    #   AreaPlot, BarChart, LinePlot, ScatterPlot,
│                    #   ScatterPlotInteractive, Histogram, PieChart, BoxPlot,
│                    #   Chromatogram, StackedChromatogram, Electropherogram, PlateMap
├── hooks/           # Custom React hooks
├── lib/utils.ts     # cn() helper (clsx + tailwind-merge)
├── server/          # Server-side utilities (being migrated out — see below)
├── utils/           # Pure utility functions
├── index.css        # Tailwind theme tokens (oklch CSS custom properties)
└── index.ts         # All client-side exports
```

## Per-Component Entries

Every public export of `src/index.ts` also ships at its own subpath
(`./ui/button`, `./composed/StatCard`, `./charts/AreaPlot`, `./ai/message`,
`./utils/colors`, `./lib/shiki`), so consumers who only need a handful of
components — and especially Jest, which has no tree-shaking and
re-evaluates the whole import graph per test file — don't pay for the full
~150-module barrel. Entries are derived automatically by
[`scripts/build/component-entries.ts`](./scripts/build/component-entries.ts),
which parses `src/index.ts`'s `export * from "@/..."` lines (the single
source of truth for the public API) rather than hand-maintaining a parallel
manifest that could drift. **Adding a component to `src/index.ts` is
sufficient** — its subpath entry appears on the next build with no other
change required, _provided_ its file shape matches its category's dominant
form (see below).

Gotchas, both load-bearing for correctness:

- **`rollupTypes` is off** (`vite.config.ts`'s `dts()` call). It was on
  before this many entries existed; with `preserveModules` + this many
  simultaneous `build.lib.entry` keys, vite-plugin-dts@4's rollup-dts pass
  only fully bundles one entry's type graph — every other entry (this
  already silently affected the pre-existing `providers/*` entries at only
  5 total entries) gets a broken `export * from '<relative path>'` pointing
  at a file that's never written. With it off, every source file gets a
  self-contained `.d.ts` mirroring its `src/`-relative path instead — which
  means the exports map's `"types"` condition points at
  `./dist/components/<category>/<Name>[/index].d.ts` (the mirrored path),
  while `"import"`/`"require"` point at `./dist/<category>/<Name>.js`/`.cjs`
  (the entry-key path, which Rollup — independent of the dts setting —
  canonicalizes correctly regardless of `rollupTypes`). These are
  deliberately different paths; don't try to unify them.
- **Two categories mix file shapes.** Most `composed/` and all `charts/`
  components are directories with a barrel `index.ts` (mirrored `.d.ts`
  lands at `<Name>/index.d.ts`); most `ui/` and all `ai/`/`utils/`/`lib/`
  entries are single files (mirrored `.d.ts` lands at `<Name>.d.ts`). Where
  a category has an exception to its own dominant shape —
  `ui/data-table` (a directory) and `composed/tdp-link` /
  `composed/tdp-url` (flat legacy files) today — the wildcard
  `"./composed/*"` / `"./ui/*"` pattern in `package.json`'s `exports` map
  can't resolve both shapes with one pattern, so those three have their own
  literal (non-wildcard) entries listed before the pattern. Adding a new
  component whose shape doesn't match its category's dominant form needs
  the same treatment, or its subpath's types will 404 while the runtime
  import still works (import/require aren't shape-sensitive the way types
  are) — a mismatch that's easy to miss unless you typecheck against the
  new subpath, not just run it.

## Server Utilities (`./server` sub-export)

Import path for consumers: `@tetrascience-npm/tetrascience-react-ui/server`

```
src/server/
├── auth/
│   └── JwtTokenManager.ts   # jwtManager singleton — resolves JWT from cookies or env
├── providers/
│   ├── buildProvider.ts               # Factory: provider config → typed provider instance
│   ├── getProviderConfigurations.ts   # Fetch available provider configs via TDPClient
│   ├── AthenaProvider.ts / SnowflakeProvider.ts / DatabricksProvider.ts
│   └── exceptions.ts                  # QueryError, MissingTableError, ProviderConnectionError, etc.
```

Key exports: `jwtManager`, `buildProvider`, `getProviderConfigurations`, `buildSnowflakeProvider`, `buildDatabricksProvider`, `getTdpAthenaProvider`, typed exception classes.

> **Migration note:** This module is being extracted out of this package. Do not add new server functionality here — new server utilities belong in the consuming application or a dedicated server package.

## MCP Server

Exposes the UI kit to AI coding agents (component lists, props/variants, usage examples). Background: [Storybook MCP for React](https://storybook.js.org/blog/storybook-mcp-for-react/) and the [`@storybook/addon-mcp`](https://www.npmjs.com/package/@storybook/addon-mcp) addon.

- **Local:** `@storybook/addon-mcp` serves the full toolset at `http://localhost:6006/mcp` under `yarn storybook` (registered in `.storybook/main.ts`).
- **Deployed (Vercel):** the static Storybook can't run the addon, so a serverless function [`api/mcp.ts`](./api/mcp.ts) serves a docs-only MCP at `/api/mcp`. At runtime it reads `storybook-static/mcp/components.json` from disk (no outbound request, no SSRF). That catalog is generated by [`scripts/mcp/build-metadata.ts`](./scripts/mcp/build-metadata.ts) as part of `yarn build-storybook`.
- [`vercel.json`](./vercel.json) is **required**, doing two things the deploy can't work without: (1) pins `buildCommand` to `yarn build-storybook` so the metadata step generates the catalog, and (2) bundles that catalog into the function via `functions.includeFiles` (it isn't part of the function's source tree) and declares the function. Without `vercel.json` the deployed function 404s (build reverts to dashboard settings, catalog never generated). Do **not** load the catalog via a JSON `import` — in this `"type": "module"` package that hit native-ESM import-attribute errors and 500'd on Vercel; the disk read is the verified-working approach.
- Do not break the `build-storybook` → metadata chain; the deployed `/api/mcp` depends on the generated `storybook-static/mcp/components.json`. Not published in the npm package (`files` ships only `dist`).

## Responsive layout: container queries, not viewport breakpoints

A component in this kit does not own the viewport — consumers drop it into
sidebars, split panes, drawers and data-app panels. A `md:` breakpoint asks
"how wide is the _screen_", which is the wrong question: the component lays
out as "desktop" inside a 380px panel on a 27" monitor. Use Tailwind 4
container queries so a component responds to the space it is actually given.
`PlateMapEditor` is the reference implementation.

Two things are load-bearing and easy to get wrong:

- **`@container` and the `@min-[…]` variants it drives must be on different
  elements.** `container-type` establishes a query context for _descendants_;
  an element cannot query its own width. Putting both on one element silently
  does nothing — no error, no warning, the layout just never changes. Split
  them: an outer `@container` wrapper, the variants on the inner element.
- **Breakpoint class maps must be static.** Tailwind scans source text, so
  `` `@min-[${n}px]:flex-row` `` produces no CSS. Write a `Record` with every
  class spelled out verbatim (see `SIDE_BY_SIDE_AT` / `FORM_WIDTH_AT`), and
  drive the variable part through a CSS custom property set in `style` instead.

A related pairing: when content can exceed its container (a dense plate grid,
a wide table), the overflow belongs in a scroll container on the component, not
on the page. Axe's `scrollable-region-focusable` then requires that container
to be keyboard-reachable — make it focusable **only when it actually scrolls**,
so roomy layouts don't collect dead tab stops, and use `role="group"` rather
than `role="region"` (`region` is a landmark, and two instances on one page
trip `landmark-unique`).

## Localisation: every user-facing string is overridable

Components render no hardcoded user-facing English — each string a consumer
might translate or reword has an optional prop with an English default. The
_shape_ of that prop follows the size of the component; do not reach for a
`labels` object by default:

- **A flat optional `xxxLabel` prop per string is the default.** It is the
  simplest API, autocompletes at the top level, and is what the kit's own
  leaf components do (`confirmLabel` / `cancelLabel` on `ConfirmDialog`, the
  four form strings on `WellMetadataForm`, the five menu items on
  `PlateMapActionsMenu`).
- **Switch to a single `labels` object only when flat props stop paying for
  themselves**: a component that composes several others and would otherwise
  have to re-declare and forward each of their label props one by one, or
  whose own string count has clearly outgrown a prop list (more than about
  eight). `PlateMapEditor` is the worked example — it forwards two dozen
  strings into its form, grid and manifest sub-components, so it takes one
  `labels` typed as the exported `PlateMapEditorLabels`, while those
  sub-components keep their flat props. Type the object against an exported
  interface and merge it over a `satisfies Required<…>` defaults table so a
  missing default is a type error rather than a blank UI
  (`WellManifestTableLabels` in `components/composed/PlateMapEditor/types.ts`).
- **Never offer both shapes for the same string** on one component.

Whichever shape: treat an explicitly `undefined` override as absent (the value
i18n lookups produce for a missing key), keep structural `ReactNode` slots (a
title, a heading) as their own props — they are content, not strings — and
guard the work with a story asserting no English survives in the rendered
subtree, not just that the replacements appear.

## React 18 support: every DOM component goes through `withRef` (UXT-77)

The kit is written against React 19, but the TDP platform shell and its Module
Federation apps share a React 18 singleton, so the peer range is
`^18.2.0 || ^19.0.0`. React 18 strips `ref` from a function component's props.
A plain function component therefore drops a consumer's `ref`, and Radix
`asChild` triggers (`<TooltipTrigger asChild><Button /></TooltipTrigger>`) lose
the ref they need for positioning, focus and outside-click. React logs
"Function components cannot be given refs".

React 18 support is temporary: it will be deprecated in favour of React 19
exports, then removed. So it stays out of the components themselves, and
everything it needs lives in [`src/lib/react18-compat.ts`](./src/lib/react18-compat.ts):

- **Leave the component untouched and export a wrapper under its name.** The
  declaration is exactly what the component is on React 19, with `ref` arriving
  in props. Below it, one commented line adds the React 18 wrapper, and the file
  exports the wrapper under the component's name:

  ```tsx
  function Button({ className, ...props }: ButtonProps) {
    return <button className={cn(buttonVariants(), className)} {...props} />;
  }

  // React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
  const ButtonWithRef = withRef("Button", Button);

  export { ButtonWithRef as Button };
  ```

  Pass the name as a **string literal**, because the build mangles function
  names; `withRef` also sets it as the plain component's `displayName`. On
  React 19 `withRef` returns the plain component itself, so there is no extra
  layer and the declared type is exact. On React 18 it returns a `forwardRef`
  object typed as the plain function: it renders identically from JSX but is not
  callable, so never call a kit component as a function (`items.map(Item)`,
  `Badge({…})`). The version check is "is React 18", not "major below 19",
  because React 19 prereleases report `0.0.0-experimental-…`. For a memoised component, keep `memo` on the plain one and
  re-memoise the wrapper: `memo(withRef("X", X.type))`. Never call
  `React.forwardRef` directly; `TetraScienceIcon` and `TetraMoleculeIcon`
  predate this and are allowlisted.

- **Inside the file, `X` is the plain component, so every JSX use renders
  `XWithRef`.** Libraries hand refs to children implicitly: an `asChild` parent,
  a props spread, or Radix `Presence` inside a `Portal`, which is how
  `<DialogOverlay />` inside `DialogContent` broke on React 18. A component that is
  never exported and never rendered in its own file needs no wrapper.
- **Compare children with `isElementOfType(child, X)`, never by identity.**
  On React 18 consumers render the wrapper, so `child.type === X`, `switch`/`case`,
  `[X, Y].includes(child.type)` and `Object.is` against the plain component all
  silently stop matching: `Tree` counted its "Load more" row, `ItemGroup` gave
  separators `role="listitem"`, and `DataTable` lost its toolbar slot.
  `isElementOfType` matches the plain component and its wrapper.
- **JSDoc stays on the component; the wrapper gets a one-line pointer.**
  Storybook's react-docgen reads the description from the plain declaration, and
  `withRef` exposes that docgen info on the wrapper, so prop tables and
  descriptions are unchanged. Editors read hover docs from the wrapper's `const`,
  so a documented component's wrapper carries
  `/** React 18 wrapper for {@link X}; see its documentation. */` above the
  marker, rather than a copy that would drift.
- **An element with its own `ref` and a `{...props}` spread composes them.**
  `<div ref={internalRef} {...props}>` lets a consumer's `ref` replace the internal
  one, and the reverse order drops the consumer's. Destructure `ref` and pass
  `useComposedRefs(internalRef, ref)` from `src/lib/compose-refs.ts`. This broke
  `Tree`'s keyboard navigation and `PromptInput`'s drop handling whenever a
  consumer passed a ref, on React 19 as well as 18.
- **Deprecating and dropping React 18.** To deprecate: also export the plain
  components (for example from a React 19 entry point) and mark the `WithRef`
  exports deprecated. To drop: delete each wrapper line, its marker and JSDoc
  pointer, export `X` itself, delete `src/lib/react18-compat.ts`, swap
  `{...inertProp(v)}` back to `inert={v}`, and `isElementOfType(c, X)` back to
  `c.type === X`.
- **`{...inertProp(value)}`** instead of `inert={value}`: React 18 drops a boolean
  `inert`, leaving "inert" content focusable.
- A component that spreads DOM props types them as `ComponentProps<"tag">`, not
  `HTMLAttributes<HTMLTagElement>`. The latter has no `ref`, so the component
  silently fails as an `asChild` child on React 18. This is how `Attachment` broke
  inside `HoverCardTrigger`.
- Effects that `setState` during mount, and updates fired from continuous events
  such as `pointermove`, flush later on React 18 than inside a React 19
  `flushSync`. Unit tests drive renders with `act()`, which flushes everything on
  both versions.

Guards: `yarn check:react18-compat`
([`scripts/build/audit-react18-compat.ts`](./scripts/build/audit-react18-compat.ts),
a step of CI's build job; its unit test only runs the rules against fixtures)
uses the type checker to fail on an unwrapped component
whose props accept `ref`, a component whose props carry DOM attributes but no
`ref`, a direct `forwardRef` or a boolean `inert`. It also requires each wrapper
to be named `XWithRef` around `X` itself with the marker comment directly above
it, fails if a wrapped component is exported unwrapped, fails if a ref-accepting
component is rendered as the plain `X` inside its own file or used there as a
value (any identity check), and fails if an element's own `ref` and a
ref-carrying spread collide. The only components allowed
DOM props without a `ref` are listed, with the reason,
in its `REF_EXCEPTIONS`; that list and the "Refs" section of README.md (every
component without a ref, grouped by why) must change together, and a stale entry
fails the audit. [`src/__tests__/react18-ref-forwarding.test.tsx`](./src/__tests__/react18-ref-forwarding.test.tsx)
renders every `withRef` export with a ref and checks the Radix `asChild`
triggers. CI's `react-18` job reruns the unit and Storybook suites on React
18.3, where Storybook's console-error check catches any ref warning.

## DataTable: large tables run TanStack in manual mode on the tesseract-tables engine (UXT-473)

`DataTable` builds two TanStack tables from the same options and state, and draws one. The engine
table ([`data-table-engine.ts`](./src/components/ui/data-table/data-table-engine.ts)) registers the
engine's `sourceFeature` and the kit's `dataTableEngineFeature` in place of TanStack's sorted and
paginated row models. The other registers `dataTableFeatures` and is the table of v1.2. The table
that is not drawing gets an empty `data` array, so it costs nothing.

- **Only a sortable table of more than `engineConfig.minRows` (10,000) rows takes the engine**
  (`engineWants`). The engine sorts text and empty values by its own rules and refuses TanStack's
  text sort functions, while the TanStack table gets the sort function v8 chose for each column
  (`withV8AutoSortFns`), so the two paths cannot sort text alike. Below the threshold TanStack sorts
  within a frame and the table keeps its v1.2.x order; above it the engine is several times faster.
  A small table also skips the columnar copy of `data` it would pay for at mount. The engine table
  takes the caller's columns, never the `withV8AutoSortFns` ones, which it would refuse. Tests lower
  `engineConfig.minRows` to run a small sample on the engine.
- **The engine refuses some tables, and the DataTable then draws the TanStack table.** It throws at
  build for any column it would sort by other rules than TanStack: a custom `sortFn`, a text sort
  function on text, `invertSorting`, `sortUndefined: "first"`, a sortable column of arrays or
  objects. `engineSupports()` catches that, and also refuses a sortable number column the engine
  stored as text because of one stray value (`"N/A"`, `Infinity`), whose numbers would sort by
  their digits. Do not replace the fallback with an error. Its answer is cached per `data` array,
  not per table: `useTable` returns a new table object whenever its options or state change, and a
  refused build keeps no source.
- **`dataTableEngineFeature` builds the query itself and does not call the adapter's
  `specFromTable`**, which throws for a sort entry on a column the source does not store.
  `table.setSorting()` accepts any id and the sort state outlives a removed column, so the feature
  keeps only entries on a column that exists and can sort, as TanStack's sorted row model does.
- **The selected row models are the kit's, not the adapter's.** They read the rows the filters
  show and are cached on the selection state and their source model, as TanStack's are. The
  adapter's `getSelectedRowModel()` walks all of `data`, hidden rows included, and builds a new
  model on each call, which loops an effect that depends on `rows`.
- **Everything passed to either `useTable` is memoized**, down to the filter rows applied before
  the engine (`useSameContent`): a new options object gives a new `useDataTable().table`, and a new
  `data` array for the engine sends the table back to its first page.

- **A page is a row window.** The engine's core row model builds Row objects for
  `state.rowWindow` alone, which the DataTable derives from the pagination state.
  `dataTableEngineFeature` reassigns the row-model APIs so they keep their v1.2 meaning:
  `getRowModel()` is the window, and `getCoreRowModel()` … `getPrePaginatedRowModel()` are every
  matching row. The full models build lazily and cost a Row per data row, so kit code reads
  `table.getRowCount()` for a count, never `getPrePaginatedRowModel().rows.length`.
- **An override must be on an API TanStack reaches through the instance.** TanStack calls some of
  its own functions statically (`table_getPageCount` calls `table_getRowCount(table)`, and
  `column_getFirstSortDir` calls `column_getAutoSortDir(column)`), and a reassigned method is not
  seen there. That is why the page maths is overridden function by function.
- **Filters go to the engine as predicates** (`splitFilters`), not through TanStack's column
  filters, whose one function per column cannot express the kit's per-row operators. A predicate
  must show exactly the rows `applyFilterCondition` shows: the parity test in
  `data-table-engine.test.tsx` runs every operator against it. A filter row the engine cannot
  answer that way (dates, mixed types, text outside ASCII, whose case folding differs in a regex, a key no column stores) is applied to `data` first.
- **The engine's select-all reads `table.getProjection()`**, which `dataTableEngineFeature`
  replaces to add the filter predicates. Keep the feature registered after `sourceFeature`.
- **Row selection state lives in `DataTable`**, not in either table, so it outlives a switch
  between the two.

## Component Patterns

**`ui/` components**: Single `kebab-case.tsx` file. shadcn/ui pattern — wraps radix-ui or @base-ui/react with CVA variants and Tailwind classes via `cn()`.

**`composed/` and `charts/` components**: Prefer a PascalCase directory with `ComponentName.tsx`, `ComponentName.stories.tsx`, and `index.ts` for new components. Some legacy composed components exist as single `kebab-case.tsx` files (e.g. `tdp-link.tsx`).

### Storybook placement (`title`) is a separate decision from the directory

Do not derive the story `title` from the source directory — they intentionally
differ. `Snippet` lives in `ui/` but is titled `Components/Data Display/Snippet`;
`Chat` lives in `composed/` but is titled `AI Elements/Conversation/Chat`. Title
by what a consumer is shopping for, not by where the file sits.

| Section               | For                                     | Sub-categories (required where listed)                                                                           |
| --------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `Foundations/`        | Tokens, type, spacing, elevation, icons | —                                                                                                                |
| `Components/`         | Reusable primitives                     | Actions · Forms & Inputs · Navigation & Menus · Layout & Structure · Overlays · Feedback & Status · Data Display |
| `AI Elements/`        | Chat & agent UI                         | Conversation · Input · Agent Activity · Attribution · Status & Effects                                           |
| `Design Patterns/`    | Compositions, app shells                | —                                                                                                                |
| `Data Viz/`           | Charts, scientific plots                | —                                                                                                                |
| `TetraData Platform/` | TDP-specific, not reusable outside TDP  | —                                                                                                                |

- A `Components/` or `AI Elements/` title **must** include a sub-category —
  `Components/MyThing` is wrong, `Components/Data Display/MyThing` is right.
- The sub-category must match that component's row in [`DESIGN.md`](./DESIGN.md)
  §3, which is the source of truth. Add the row in the same change.
- There is no "Other" bucket, and do not invent a new top-level section for one
  or two stories — surface it instead. A new sub-category also needs adding to
  `storySort.order` in `.storybook/preview.ts`, or it sorts alphabetically into
  an arbitrary position.
- **Zephyr safety:** the scripts read only the **last** title segment and the
  source directory, so re-nesting a story preserves its test case IDs; changing
  the last segment does not. Story IDs (and therefore external deep links) do
  change when the category path changes.

Full rationale and the taxonomy's provenance: [`DESIGN.md`](./DESIGN.md) §3.1.

## Design System

See [`DESIGN.md`](./DESIGN.md) for the full design document — tokens, component inventory, API conventions, theming guide, and architectural decisions.

### Styling

- Tailwind CSS 4 utility classes via `cn()` from `src/lib/utils.ts`
- CVA (`class-variance-authority`) for variant definitions
- Design tokens as CSS custom properties in `src/index.tailwind.css` (oklch color space)
- Icons from `lucide-react`
- Dark mode via `.dark` class on `<html>` — all tokens redefined under `.dark { }` in `src/index.tailwind.css`

#### Kit CSS must not make document-level claims (SW-2596)

The kit is consumed as a library inside someone else's document — including as a
Module Federation remote in the TetraScience platform shell, where a remote's
`<style>` is appended after the host's and never removed. Unlayered
`:root { --border: … }` or `.divider { width: 2px }` therefore restyled every
other TDP page until a reload (PUI-5962). The rules, enforced by
`yarn check:css-leaks` (runs in `yarn build`, fails CI):

- **Every selector rule the kit writes itself lives in `@layer ts-ui-kit`** —
  the token blocks in `src/index.tailwind.css` and every component `.scss`.
  Layered rules never outrank a consumer's unlayered CSS. The two intentional
  exceptions: utilities go through `@utility` (Tailwind emits them into
  `utilities`), and `@keyframes` / `@font-face` / `@property` stay top-level
  because they are not selector-matched — so kit keyframes are `ts-`-prefixed
  (`ts-shimmer`), never generic names a host might also define.
- **Start every `.scss` — and `src/index.tailwind.css`, before its imports —
  with the order statement**
  `@layer properties, theme, base, components, utilities, ts-ui-kit;`. A
  layer's position is fixed by its first appearance: Vite concatenates the
  `.scss` chunks _before_ Tailwind's output, and the `layer(theme)` /
  `layer(utilities)` imports would otherwise fix those two first. `properties`
  (Tailwind's `@property` fallback for older browsers) must stay lowest;
  `yarn check:css-leaks` asserts the emitted order of every published file.
- **Namespace component class names by component** (`.histogram-legend-divider`,
  not `.divider`; `.platemap-legend__item`, not `.legend-item`). Layering does
  not help when the host has _no_ competing declaration — the kit's value then
  applies to any host element that happens to share the class name. The gate
  enforces this too: every selector inside `ts-ui-kit` must name something the
  kit owns — `[data-slot=…]`, `[data-ts-…]`, a `ts-`-prefixed class, or a
  component prefix registered in `KIT_CLASS_PREFIXES`
  ([`scripts/build/audit-css-leaks.ts`](./scripts/build/audit-css-leaks.ts)).
  A new component `.scss` with its own prefix registers it there.
- **Never select `html`, `body`, `:root` or `*` outside `@layer base`** and add
  to that layer only what a preflight legitimately owns.

`dist/index.scoped.css` is generated from `dist/index.css` by
[`scripts/build/build-scoped-css.ts`](./scripts/build/build-scoped-css.ts): every
unlayered rule plus the `ts-ui-kit` and `base` layers is confined to
`[data-ts-ui-root]` (`:root`/`html`/`body` → the marker, `.dark` → `.dark [marker]`,
`*` and bare pseudos cover the marker itself). Tailwind's `theme` / `properties` /
`components` / `utilities` are left global on purpose — see the header of
[`scope-kit-css.ts`](./scripts/build/scope-kit-css.ts). Consumers of the scoped
entry mark their shell and any portaled `*Content` surface with the attribute;
the kit does **not** stamp it on its own portals, because in the global entry that
would shadow a consumer's `:root` token overrides inside every dialog.

### Key Design Principles

- **Data-dense by default** — sized for scientific dashboards, not marketing pages
- **Consistent color semantics** — green = success, orange = caution, red = error, blue = action
- **Dark mode is first-class** — every token defined for both `:root` and `.dark`, charts contrast-checked in both
- **Accessibility is non-negotiable** — Radix primitives handle focus traps, ARIA, keyboard nav; WCAG AA contrast minimum

### Component API Conventions

- `variant` / `size` props via CVA; `asChild` via Radix slot; `className` for Tailwind overrides
- Compound components re-export named sub-components alongside root (e.g. `Dialog`, `DialogTrigger`, `DialogContent`)
- Chart components use `CHART_COLORS` from `src/utils/colors.ts` and `usePlotlyTheme` hook for theme sync

### Heavy dependencies must stay lazy (SW-2007)

The kit ships preserved ES modules with all deps externalized, so a static import of a heavy library lands it in every consumer's **main** chunk. Never statically import these — use the established lazy paths:

- **ts-lib-viz**: never import a value from `"@tetrascience-npm/ts-lib-viz/*"` (types via `import type` are fine). Wrap the chart component in `withViz()` and use `plot` / `palettesFor` / `getLoadedViz()` from `src/components/charts/viz/viz-loader.tsx`. Unit tests call `await loadViz()` in `beforeAll`, and Storybook preloads it in `.storybook/preview.ts`.
- **Plotly**: never `import Plotly from "plotly.js-dist"` (types via `import type` are fine). Draw via `loadPlotly()` / `getLoadedPlotly()` from `src/components/charts/plotly-loader.ts` (see any chart component for the pattern).
- **Shiki**: never import from `"shiki"` at runtime (full bundle ≈ 200 grammars; OOMs consumer builds). Use the shared slim highlighter in `src/lib/shiki.ts` (`shiki/core` + explicit language set; extend via `registerCodeBlockLanguage`).
- **mermaid / KaTeX / streamdown plugins**: only via `useStreamdownPlugins()` (`src/components/ai/use-streamdown-plugins.ts`), which dynamic-imports the plugin set. Do not statically import `@streamdown/*` plugins or `src/components/ai/streamdown-plugins.ts` from component code.

#### Optional peer dependencies

The lazy paths above keep heavy deps out of a consumer's **bundle** when the component is unused, but a hard `dependency` is still **installed** for everyone. To also keep them out of `node_modules` when unused, the heaviest, narrowest-used ones are declared as **optional `peerDependencies`** (`peerDependenciesMeta.<pkg>.optional = true`) and duplicated in `devDependencies` (so the kit's own Storybook/tests/build still resolve them):

- `@tetrascience-npm/ts-lib-viz` — required only by `Chart` and the `charts/` components. It ships a CommonJS build, so Jest loads the real package and `jest-setup` registers no mock for it.
- `plotly.js-dist` — required only by `ChartTooltip`.
- `@streamdown/mermaid`, `@streamdown/math` — required only by `MessageResponse` / `Reasoning` (markdown).
- `@tetrascience-npm/request` — required only by the `./telemetry` entry. Not heavy, but narrow: nothing outside `src/telemetry/` imports it, and that entry is not in the root barrel.

Consumer contract: apps that use these components must install the matching peer themselves; apps that don't never pull it. **How a missing peer surfaces depends on the import shape (SW-2472), so don't assume the bundler catches it.** A _named_ static import from an optional-peer stub is a hard Rollup error, which is why a root-entry build fails without `@streamdown/math`/`@streamdown/mermaid` even when no AI component is used — `streamdown-plugins.ts` is only reached dynamically, but a dynamic-import target is still in the module graph and its named imports must resolve. A _default-only dynamic_ import — `plotly.js-dist` via `plotly-loader.ts` — resolves to an empty stub, the build exits 0, and the only signal is the loader's runtime guard. When adding an optional peer, know which of the two you have; if it's the second, the runtime guard is the whole safety net and must reject a stub, not just a rejected import. `shiki` / `@shikijs/*` / `@streamdown/cjk` stay regular `dependencies` (the `CodeBlock` primitive is broadly used and their install size is modest). When adding a component that pulls a new heavy dep, decide deliberately between hard dep (broadly used) and optional peer (heavy + narrow), and keep the loader's runtime guard message pointing at the install command.

## Testing

- **Prefer Storybook play function tests** for React components — real browser via Playwright, more realistic than jsdom
- Unit tests (`*.test.ts` / `*.test.tsx`) for pure utilities, hooks, and non-visual logic only
- Do not manually assign `parameters.zephyr.testCaseId` values — generate or repair them through `sync-storybook-zephyr`

### Driving a `Select` from a play function

Use `selectOption(trigger, name)` / `openSelect(trigger)` from
[`.storybook/select-interactions.ts`](./.storybook/select-interactions.ts) —
never `userEvent.click(trigger)` followed by a bare
`body.findByRole("option", …)`. `SelectContent` is portal-rendered and
positioned in a layout effect, so the option is not in the DOM on the next
tick; Testing Library's default 1000 ms `asyncUtilTimeout` is enough locally
but not on a loaded CI runner under coverage instrumentation

### Docs "Show code" must show component code

Storybook prints the raw story-object source (play function, zephyr ids and
all) for stories it can't derive a snippet for. Two things keep the docs code
panels clean, and a unit test
([`scripts/storybook-docs/__tests__/audit-story-sources.test.ts`](./scripts/storybook-docs/__tests__/audit-story-sources.test.ts))
fails CI when a story regresses:

- A global `docs.source.transform` (`.storybook/source-transform.ts`, wired
  in `preview.ts`) extracts just the `render` body from the static story
  source — zero-arity inline renders (JSX or hooks-demo block bodies) work
  with no extra parameters.
- Stories whose render is a **local helper call** need
  `docs: { source: { type: "dynamic" } }` (usually at meta level) so the
  rendered tree is serialized; stories rendering **file-local wrapper
  components** must either inline the wrapper into the render or hand-write
  `docs: { source: { code: …, language: "tsx" } }` usage (see DataAppShell,
  AssistantLayout, PlateMapEditor). Full-page showcases may hide the panel
  with `docs: { canvas: { sourceState: "none" } }`.

Run the audit directly with `yarn tsx scripts/storybook-docs/audit-story-sources.ts`
— its output names the offending story and the fix.

### Shipped Jest support for consumers (`./jest-setup` sub-export)

[`src/jest-setup.tsx`](./src/jest-setup.tsx) is a single self-registering setup file — consumers add it to Jest's `setupFiles`. On import (guarded on the module-scoped `jest` wrapper variable — it is NOT a real global, so read it as a free variable behind `typeof`) it calls `jest.mock(id, factory)` for every dep Jest's CJS runtime can't load — ESM-only packages (streamdown, shiki/@shikijs subpaths, use-stick-to-bottom, react-resizable-panels) and optional peers (plotly.js-dist, @rdkit/rdkit, @streamdown/math|mermaid) — and installs jsdom shims (ResizeObserver, matchMedia, pointer capture; verified against this repo's jsdom ^28, which implements none of them natively — these are load-bearing, not defensive). Mock registration is non-virtual when the module resolves (Jest keys it by real path) with a `{ virtual: true }` fallback when it doesn't (`import`-only exports or uninstalled peers; virtual bare-specifier mocks are keyed by the specifier and intercept globally — verified empirically against real Jest, both directions). **When adding a dependency, check whether it's ESM-only (`"type": "module"` with no `require` export condition); if a kit module imports it — statically or via the lazy loaders — add a registration there**, or Jest consumers regress to `ERR_REQUIRE_ESM`. Registrations use exact module ids (including each `@shikijs/langs/<lang>` the `CodeBlock` highlighter loads), so extending `src/lib/shiki.ts`'s language set means extending `KIT_SHIKI_LANGUAGES` there too — a test asserts they stay equal. Entry basename must not be `index` — vite-plugin-dts emits a flat `<basename>.d.ts` per entry and a second `index` clobbers the root `dist/index.d.ts`.

**A dependency that cannot be stubbed is inlined instead (UXT-472).** A stub only works for something a test can do without, such as a highlighter or a chart renderer. TanStack Table v9 is ESM-only and is the engine of `DataTable`, which the root barrel reaches, so `vite.config.ts` lists it in `inlinedNames`: Rollup compiles `@tanstack/react-table` and its transitive `@tanstack/table-core` into `dist/vendor/` in both formats, tree-shaken to the features `DataTable` registers. Three things are load-bearing. `lib.fileName` rewrites `node_modules/` to `vendor/`, because npm and Yarn leave every `node_modules` directory out of a packed tarball. `copyInlinedLicenses()` ships each inlined package's licence beside its code. And the inlined packages' own dependencies must be direct `dependencies` of the kit so they stay external and resolvable (`@tanstack/react-store`, `@tanstack/store`). `@tanstack/react-table` stays in `dependencies` for its types only. `scripts/verify-jest-consumer` renders and sorts a `DataTable` with no TanStack Table package installed.

**The DataTable's engine is inlined as a `devDependency` (UXT-473).** `DataTable` sorts and filters on `@tetrascience-npm/ts-lib-tesseract-tables`, through its `./tanstack` adapter. That package is ESM-only too, so it is compiled into `dist/vendor/` like TanStack Table. It must stay out of `dependencies` and `peerDependencies`: its `package.json` declares non-optional peers on React 19, the kit itself, ts-lib-viz and lucide-react (for the grid components of its root entry), and npm installs or enforces a dependency's peers, which fails a React 18 app's install. Anything outside those two lists is bundled, so being a `devDependency` is what inlines it. Import only the `./tanstack` entry, never the root, which pulls in React components and the kit. Keep its types out of the kit's public `.d.ts` files, because a consumer does not have the package: everything that names them lives in `data-table-engine.ts`, and `data-table.tsx` exports types built from `dataTableFeatures` alone. The engine marks each projection with `performance.measure`, which Jest's jsdom lacks; `ensureUserTiming()` in `data-table-engine.ts` covers that, and `verify-jest-consumer` is what caught it.

**Dynamic-import gotcha (load-bearing):** several of these deps (plotly, the shiki subpaths) are reached via dynamic `import()`, not a static `import`. Rollup's CJS output keeps an external dynamic `import()` as a _native_ `import()` by default — invisible to `jest.mock`, and Jest throws `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG` the moment it's reached. `vite.config.ts`'s `output.dynamicImportInCjs: false` rewrites these to an interop-wrapped `require()` instead, which Jest _can_ mock — but that interop helper unconditionally does `namespace.default = <raw factory return>` with **no `__esModule` check**. A mock factory for one of these must return the value the consuming code expects at `.default` **directly** — `() => []`, not `() => ({ default: [] })` — or the double-wrap surfaces as a runtime `TypeError` the first time the "mocked" path is actually exercised, not at registration time. `@rdkit/rdkit` also has a supported, more accurate escape hatch for real behavioral tests: `configureRDKit({ importFactory })` (exported from `composed/MoleculeStructure`) injects a fake module directly, bypassing the dynamic import entirely — see `src/components/composed/MoleculeStructure/__tests__/rdkit-loader.test.ts` for a fuller fake to model one on.

**Verification:** unit tests of `jest-setup.tsx`'s exported helpers (`src/__tests__/jest-setup.test.tsx`) run under Vitest against fake APIs — they can't exercise Jest's actual module system, Rollup's real interop output, or the `jest`-wrapper-variable self-activation path. [`scripts/verify-jest-consumer/`](./scripts/verify-jest-consumer) is a real-Jest (not Vitest) project that packs the kit and renders `CodeBlock`/chart/`MoleculeStructure` through the actual compiled dist and the shipped `jest-setup` — this is what would have caught the dynamic-import and interop-shape bugs above. It runs on every CI build (`.github/workflows/ci.yml`'s "Verify Jest consumer support" step) unconditionally rather than path-gated on `src/jest-setup.tsx`/`vite.config.ts` — a change to a _mocked source file_ itself (e.g. `src/lib/shiki.ts`, `src/components/charts/plotly-loader.ts`) can just as easily break what needs mocking, and the check is cheap enough (well under a minute) that gating it isn't worth the blind spot. Run `yarn verify:jest-consumer` locally too before a release or when iterating on this file, for a faster feedback loop than waiting on CI.

It deliberately does **not** install the packed tarball as a normal npm dependency (`link-kit.js` extracts it directly into `node_modules` instead, via a `pretest` hook). A real dependency install would also install the kit's _own_ declared dependencies — including the AWS SDK packages `src/server/**` uses, which this project never touches (it only renders client components) but which transitively pull in versions of `protobufjs`/`fast-xml-parser` that dependency scanning flags, with no way to fix them here since the code path is never exercised. Its `devDependencies` are a deliberately explicit, minimal set — derived by `grep -o 'require("[^"]*")'` against the built `.cjs` for each tested subpath — covering exactly what those subpaths need at runtime (`lucide-react`, `radix-ui`, `class-variance-authority`, React). **Testing a new subpath here that needs a different real dependency means adding it explicitly** — resist the temptation to widen this by depending on the kit as a whole again.

## Code Style

- ESLint 9 flat config (`eslint.config.js`) + Prettier (`.prettierrc`)
- Do not use `eslint-disable` comments — refactor instead
- `@ts-ignore` allowed only with a description
- Flag all `any` usage (new and existing) — incrementally eliminating to enable `no-explicit-any`

## Publishing

```bash
yarn release          # semantic-release (CI use only — the Release workflow runs it)
yarn release:dry-run  # Preview the next version without publishing
```

Convention: uses [Conventional Commits](https://www.conventionalcommits.org/) for versioning — `feat:` → minor bump, `fix:` → patch bump, `feat!:` / `BREAKING CHANGE:` → major bump.

Process: [CONTRIBUTING.md › Release Process](./CONTRIBUTING.md#release-process). Load-bearing details:

- **semantic-release never commits.** `main` is push-protected, so a prep PR bumps `package.json` and
  `CHANGELOG.md` before `Release` is dispatched. The `Release prep` workflow opens it:
  `scripts/release/prepare-release.ts` computes the version and notes with semantic-release's own
  commit analyzer and notes generator (`release.config.js`'s options), so nobody types a version.
  `scripts/release/verify-package-version.js` (a local plugin in `release.config.js`) fails `Release`
  before tagging unless `package.json` and the newest `CHANGELOG.md` entry match and nothing
  releasable merged after that entry. It imports `next-version.ts` directly, which works because
  Node 24 strips its types: keep that file to erasable TypeScript with no extensionless imports. The
  shared publish workflow rejects a tag that doesn't match `package.json`.
- **Betas and alphas are named for the next release.** The reusable `next-version.yml` runs
  `scripts/release/next-version.ts` — semantic-release's own commit analyzer with `release.config.js`'s
  options and `tagFormat`. Betas (`publish-public.yml`, `publish-merge.yml`) take
  `--prerelease beta`'s `X.Y.Z-beta.N` — N counts merges since the next version last changed, so it
  restarts at 1 per version — and pass it to the shared workflow's `prerelease_version` input
  (ts-ci-cd-lib), which publishes it verbatim. PR alphas (`publish-pr.yml`) write the plain version
  through `pre_install_command` and keep the shared `-alpha.<run>.<attempt>` suffix, since open PRs
  share a next version. A new caller of the shared publish workflow needs the same steps. Keep the
  two in step: a change to the analyzer config changes both.
- **Alphas are opt-in** via the `alpha` PR label (`publish-pr.yml`).
- **Storybook's version badge shows the npm build it was built with.** On the production deploy
  (ui-toolkit.tetrascience.com, built from `main`), the Introduction page asks the npm registry for
  the current `latest` and `beta` and shows whichever has this build's commit as its `gitHead` (the
  release once the commit is tagged). Otherwise it shows the newest beta, flagged as still publishing
  for an hour after the build and as from an earlier commit after that, and the install snippet adds
  `@beta` whenever a beta is shown. Previews and local runs show `package.json`'s version. The commit,
  environment and build time come from Vercel's `VERCEL_GIT_COMMIT_SHA` / `VERCEL_ENV` and the build
  clock via `.storybook/main.ts`'s `env`; the logic is in `.storybook/deployed-version.ts`.

## Zephyr Integration

- **Branch and PR naming compliance (required for Zephyr automation):** every
  working branch must be named with its Jira issue key as the prefix —
  `SW-1234-short-kebab-description` (e.g. `SW-2352-v1-release-prep`). Create
  the Jira issue first if none exists. PR titles must follow
  `type: SW-1234 Description` (e.g. `docs: SW-2549 Audit Storybook code
panels`) — the `check` CI job (semantic PR title) rejects anything else.

- Zephyr HTTP is handled by a shared internal `ts-lib-zephyr-nodejs` library (`ZephyrClient` + helpers). The repo's scripts are thin wrappers around it — JUnit parsing, story parsing/write-back, cycle resolution, and folder mapping stay local.
- Test results reported to Zephyr Scale via `scripts/zephyr/report-zephyr-results.ts`.
- Story-to-testcase sync handled by `scripts/zephyr/sync-storybook-zephyr.ts`
- Test case IDs live in story parameters: `parameters.zephyr.testCaseId`
- Do not manually invent, copy, reuse, or paste Zephyr test case IDs between stories.
- For new stories, leave `parameters.zephyr.testCaseId` absent or set it to `""`; let `sync-storybook-zephyr` generate the real ID.
- If a story has an incorrect or duplicated non-empty ID, clear only the incorrect story's `testCaseId` to `""`, then run the Zephyr sync workflow.
- Generate/backfill IDs by applying the `zephyr_sync` label to the PR. Confirm the workflow commits the generated IDs back to the branch.
- After Zephyr sync changes, verify there are no duplicate non-empty IDs before merging.
- Multiple IDs in legacy test names may appear as `[SW-T100,SW-T101]`; prefer `parameters.zephyr.testCaseId` for story metadata.
