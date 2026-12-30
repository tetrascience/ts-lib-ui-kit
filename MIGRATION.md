# Migration Guides

- [v1.2.x → v1.3.0](#migrating-from-v12x-to-v130) — next release. `DataTable` runs on TanStack
  Table v9: column types and the `useDataTable().table` instance change. A sortable table of more
  than 10,000 rows sorts and filters on the tesseract-tables engine, which orders empty values and
  text by its own rules. `TDPLink` is no longer underlined at rest.
- **[v1.1.x → v1.2.0](#migrating-from-v11x-to-v120)** — current release. Charts draw through
  ts-lib-viz: a new optional peer, and some chart props now have no effect.
- [v0.7.x → v1.0.0](#migrating-from-v07x-to-v100) — chart renames, removed components, optional
  peer dependencies, per-component imports.
- [Legacy: atom/molecule/organism → shadcn/Radix UI](#migration-guide-ts-lib-ui-kit-v2-shadcnradix-ui)
  — the older restructure, kept for apps still on the pre-shadcn architecture.

---

## Migrating from v1.2.x to v1.3.0

> **Jira:** [UXT-472](https://tetrascience.atlassian.net/browse/UXT-472) (DataTable on TanStack
> Table v9, keyboard sort, `aria-sort`, `getRowId`) ·
> [UXT-473](https://tetrascience.atlassian.net/browse/UXT-473) (sort, filter and select-all of large
> tables on the tesseract-tables engine) ·
> [UXT-342](https://tetrascience.atlassian.net/browse/UXT-342) (link style)

`DataTable` moves from TanStack Table v8 to v9. A table that passes plain column objects and data
renders, sorts, pages, filters and groups as before. The changes below are **breaking** for an app
that does any of these:

- types its columns with TanStack's `ColumnDef`,
- reads the table instance from `useDataTable()`,
- uses a TanStack feature the DataTable does not register,
- counts the buttons or tab stops in a sortable header.

### Upgrade checklist

1. Replace `ColumnDef<Row>` from `@tanstack/react-table` with `DataTableColumnDef<Row>` from the kit.
2. Replace `table.getState()` with `table.state`.
3. Rename `sortingFn` to `sortFn` in column definitions.
4. Check each TanStack API you call on a row, column, cell or the table against
   [the registered features](#only-the-registered-tanstack-features-are-available).
5. Check tests that count the buttons or tab stops in a sortable header.
6. For a sortable table of more than 10,000 rows, check tests and screenshots that pin the order of
   a sorted column holding empty values, accented text or text that starts with a digit against
   [the engine's sort order](#large-tables-sort-and-filter-on-the-tesseract-tables-engine).

### Column and table types

TanStack Table v9 puts the table's feature set first in every type, so `ColumnDef<Row>` no longer
compiles. The kit exports the types bound to the DataTable's feature set:

```tsx
// Before
import type { ColumnDef } from "@tanstack/react-table";
const columns: ColumnDef<Row>[] = [{ accessorKey: "name", header: "Name" }];

// After
import type { DataTableColumnDef } from "@tetrascience-npm/tetrascience-react-ui";
const columns: DataTableColumnDef<Row>[] = [{ accessorKey: "name", header: "Name" }];
```

| v1.2.x                                             | v1.3.0                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| `ColumnDef<Row>`, `ColumnDef<Row, unknown>`        | `DataTableColumnDef<Row>`                                                 |
| `Table<Row>` for `useDataTable().table`            | `DataTableInstance<Row>`                                                  |
| `Row<Row>`, `Column<Row>`, `Cell<Row, V>`, …       | Add `DataTableFeatures` first: `Row<DataTableFeatures, Row>`              |
| `interface ColumnMeta<TData, TValue>` augmentation | `interface ColumnMeta<TFeatures extends TableFeatures, TData, TValue>`    |
| Row type of `unknown` or a primitive               | An object or an array. `DataTable` and `useDataTable` now require it      |
| `VisibilityState`                                  | `ColumnVisibilityState`. The `columnVisibility` prop's shape is unchanged |

### `useDataTable().table` is a v9 table

| v1.2.x                                       | v1.3.0                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `table.getState()`                           | `table.state`                                                                                          |
| `table.getState().pagination`                | `table.state.pagination`                                                                               |
| `table.getFilteredRowModel()`                | `table.getPrePaginatedRowModel()`. The DataTable filters `data` itself, so the two always matched      |
| `const { getValue } = row`                   | `row.getValue("name")`. Row, cell, column and header methods can no longer be destructured             |
| `rows.map(row.getVisibleCells)`              | `rows.map((row) => row.getVisibleCells())`                                                             |
| `table.getIsSomeRowsSelected()` for "partly" | `table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()`. It is now true when all are selected |
| `sortingFn`, `column.getSortingFn()`         | `sortFn`, `column.getSortFn()`                                                                         |

### `table` is a new object when the table changes

In v1.2.x `useDataTable().table` was one object for the life of the DataTable. In v9 it is a new
object whenever the data, the columns, `getRowId` or the table state changes, so an effect that
lists `table` as a dependency re-runs on each of those. Depend on the state you read instead:

```tsx
const { table } = useDataTable<Row>();
const { rowSelection } = table.state;
useEffect(() => {
  onSelect(table.getSelectedRowModel().rows.map((row) => row.original));
  // `table` is left out: it also changes on a sort or a page change.
}, [rowSelection, onSelect]);
```

Pass `columns`, `data` and `getRowId` as stable references (module constants, `useMemo`,
`useCallback`). An inline value gives a new `table` on every render.

### Only the registered TanStack features are available

v8 bundled every feature. v9 exposes an API only when its feature is registered, and the DataTable
registers the ones it uses: **column order, size and visibility, and row pagination, selection and
sorting**, with every built-in sort function. An API from any other feature is now `undefined` at
run time and a type error at build time. That covers column pinning, column resizing, row
expanding, row pinning, faceting, and TanStack's own column filtering, global filtering and
grouping, for example `column.pin()`, `row.getIsExpanded()` and `column.setFilterValue()`.

The DataTable's own `enableFiltering` and `enableGrouping` do not use those TanStack features and
are unaffected. If your app needs one of the others, tell the UX Tools team.

### Sortable headers are buttons

A sortable column header now holds a native `<button data-slot="data-table-sort">` around its sort
icon, named by the header label. Before, only a mouse could sort.

- A keyboard user can Tab to the button and press Enter or Space to sort. Each sortable column adds
  one tab stop.
- Clicking anywhere on the header label or icon still sorts.
- The `<th>` carries `aria-sort`: `ascending` or `descending` on the sorted column, `none` on the
  other sortable columns, and no attribute on a column that cannot sort.
- The label is outside the button, so a `header` template that renders its own control stays valid
  markup. A click on a link, button, input, select or textarea in the template no longer sorts the
  column. In v1.2.x it bubbled to the sort handler.
- A tooltip trigger around the label still works as before: hovering opens the tooltip, and
  clicking the label sorts.
- In tests, select the button by role (`getByRole("button", { name: "Name" })`) or by
  `[data-slot="data-table-sort"]`.

### Large tables sort and filter on the tesseract-tables engine

A table with `enableSorting` and more than 10,000 rows runs TanStack Table in manual mode. TanStack
keeps the sort, page and selection state, and the tesseract-tables engine
([`@tetrascience-npm/ts-lib-tesseract-tables`](https://www.npmjs.com/package/@tetrascience-npm/ts-lib-tesseract-tables))
sorts and filters the rows from a columnar copy of `data`. No prop, type or export changes. A sort
of 100,000 rows that took a few hundred milliseconds takes a few tens.

**Every other table is unchanged.** A table of 10,000 rows or fewer, or one without `enableSorting`,
stays on TanStack's own row models and sorts exactly as in v1.2.x. TanStack sorts a table of that
size within a frame, so it gains nothing from the engine.

**On the engine the sort order differs from TanStack's in these cases.** Plain numbers, dates and
unaccented letters sort as before. A table that grows past 10,000 rows therefore changes order in
these cases too.

| Column holds                          | 10,000 rows or fewer (TanStack)     | More than 10,000 rows (engine)                          |
| ------------------------------------- | ----------------------------------- | ------------------------------------------------------- |
| `null` among numbers, booleans, dates | Sorted as if it were `0` or `false` | Last, ascending and descending                          |
| `undefined`                           | Last ascending, first descending    | Last, ascending and descending                          |
| Text that starts with a digit         | After the letters ascending         | Before the letters, in number order (`"9"` then `"10"`) |
| Accented text                         | After `z`                           | Beside its base letter (`élan` after `eagle`)           |

**Some large tables stay on TanStack's own row models too**, and sort exactly as in v1.2.x. The
engine sorts by its own rules only, so the DataTable keeps a table off it when any sortable column
has:

- its own `sortFn` function,
- a text sort function by name (`"text"`, `"alphanumeric"` or their case-sensitive forms) on a text
  column,
- `invertSorting`, or `sortUndefined: "first"`,
- array or object values,
- numbers with a value among them that is not a finite number, such as `"N/A"` or `Infinity`. The
  engine would store such a column as text and sort its numbers by their digits.

To move such a table onto the engine, drop the option, clean the values, or set
`enableSorting: false` on the column.

**Filtering shows the same rows as before.** The engine answers the `FilterCondition` operators by
the rules `applyFilterCondition` has always used. A filter on a column of dates, of mixed types, of
text outside ASCII, or on a key that no column reads is applied before the engine, by the same rules.

**The table instance keeps its row models.** On `useDataTable().table`, `getRowModel()` and
`getPaginatedRowModel()` hold the rows on screen. `getCoreRowModel()`, `getFilteredRowModel()` and
`getPreSortedRowModel()` hold every row that passes the filters, in `data` order.
`getSortedRowModel()` and `getPrePaginatedRowModel()` hold them in sorted order. For a count, prefer
`table.getRowCount()`: the full models build a row object for every row the first time they are read.

**Select-all follows the filters.** `table.toggleAllRowsSelected()`, `getIsAllRowsSelected()` and the
selected row models read the engine's matching rows on every page, as they read the filtered rows
before. `getSelectedRowModel()` leaves out a ticked row that a filter hides, so a bulk action reaches
only rows the user can see; the row stays ticked in `table.state.rowSelection`.

**Keep `data` and `columns` stable between renders**, with `useMemo` or a constant outside the
component. This was already TanStack's guidance. On a table of more than 10,000 rows the engine
copies `data` into its own store when either one changes identity, so an array literal in the render
body costs a copy on each render.

### New: `getRowId`

`DataTable` accepts `getRowId`. Without it a row's id is its index, so row selection stays on a
position. With it, selection follows the record when `data` is re-sorted, filtered or refetched:

```tsx
// At module scope, so the function is the same on every render.
const getRowId = (row: Row) => row.id;

<DataTable columns={columns} data={data} getRowId={getRowId} />;
```

### Packaging

- TanStack Table v9 is published as ES modules only, which Jest's CommonJS runtime cannot load. The
  kit therefore compiles it into its own `dist/vendor/` and no longer imports
  `@tanstack/react-table` at run time. Jest needs no new configuration.
- `@tanstack/react-table` stays a dependency of the kit, now at `^9.3.6`, because the kit's types
  import it. `@tanstack/react-store` and `@tanstack/store` are new dependencies.
- The tesseract-tables engine is compiled into `dist/vendor/` the same way and is not a dependency of
  the kit. Do not install it for the DataTable's sake.
- An app that imports `@tanstack/react-table` itself resolves its own copy. Keep it on v9 if you
  pass its types to the kit. Under Jest that import needs your own transform for the package, as
  any ES-module-only dependency does.

### `TDPLink` is no longer underlined at rest

`TDPLink` now shows its underline on hover only, matching the `link` variants of `Button` and
`Badge`.

- **Add `className="underline"` to a `TDPLink` inside a block of body text.** Without the underline
  the link differs from the surrounding text by colour alone, at about 2.1:1, below the 3:1 that
  WCAG 1.4.1 requires. A link that stands on its own (a table cell, a toolbar, a card footer) needs
  no change.
- **An app's own global `a { color: … }` rule now applies to `TDPLink`.** The colour used to be an
  inline style; it is now the layered `text-primary` utility class, which any unlayered rule
  outranks. Pass a colour class through `className` to set it per link.

---

## Migrating from v1.1.x to v1.2.0

> **Jira:** [UXT-251](https://tetrascience.atlassian.net/browse/UXT-251) and
> [UXT-276](https://tetrascience.atlassian.net/browse/UXT-276) (charts on ts-lib-viz) ·
> [UXT-453](https://tetrascience.atlassian.net/browse/UXT-453) (peer range) ·
> [UXT-77](https://tetrascience.atlassian.net/browse/UXT-77) (React 18) ·
> [UXT-255](https://tetrascience.atlassian.net/browse/UXT-255) (typeface)

No prop or export is removed or renamed, so your app still typechecks. Two things can still change
what your users see. Check them before upgrading if your app renders charts.

1. **The charts need `@tetrascience-npm/ts-lib-viz`.** In 1.1.x they drew with Plotly. In 1.2.0
   every chart draws through ts-lib-viz instead. A missing ts-lib-viz does not fail the build: the
   chart renders as an empty box and the console logs `Failed to load '@tetrascience-npm/ts-lib-viz'`.
2. **Some chart props now have no effect.** ts-lib-viz has no equivalent for them. Code that passes
   them still compiles, but they are ignored. The full list is
   [below](#chart-props-that-v120-ignores). The one most likely to matter is Chromatogram peak
   selection.

### Upgrade checklist

```bash
# 1. Upgrade
yarn add @tetrascience-npm/tetrascience-react-ui@^1.2.0

# 2. If you render any chart, install ts-lib-viz. Any 0.x from 0.1.6 is accepted.
yarn add @tetrascience-npm/ts-lib-viz

# 3. Keep plotly.js-dist only if you use ChartTooltip. No chart needs it any more.
```

Then check your app against [the props that no longer apply](#chart-props-that-v120-ignores) and
open a page with each chart you use.

### Chromatogram peak selection no longer works

`Chromatogram` still draws its traces, peak labels, regions and boundary markers. It no longer
reacts to clicking or hovering a peak. These props are accepted and do nothing:

- `selectedPeakIds`: no peak is drawn as selected.
- `onPeakClick` and `onPeakHover`: never called.
- `selectionAppearance`: has nothing to style.

No error or warning is shown. If your app selects peaks, for example to open peak details or to
link a peak to a table row, keep that interaction outside the chart, such as a peak table or list
beside it, or stay on 1.1.x until ts-lib-viz supports peak selection. That gap is tracked for v1.3.0
in [UXT-245](https://tetrascience.atlassian.net/browse/UXT-245).

### Chart props that v1.2.0 ignores

Each of these props is still accepted and type-checks, but has no effect in 1.2.0. Each component's
JSDoc carries the same list.

| Component                                 | Props with no effect                                                                  | What you get instead                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Chromatogram`                            | `selectedPeakIds`, `onPeakClick`, `onPeakHover`, `selectionAppearance`                | No peak selection (see above)                                                                            |
| `Chromatogram`                            | `annotationStyle`, `annotationOverlapThreshold`                                       | Peak labels draw in ts-lib-viz's one style: no arrow-or-inline choice and no overlap stagger             |
| `Chromatogram`                            | `titleFontSize`, `titleTopMargin`                                                     | The kit's title style                                                                                    |
| `Chromatogram`                            | The crosshair, export button and legend toggle                                        | Not drawn                                                                                                |
| `StackedChromatogram`, `Electropherogram` | Click and hover selection, annotation arrows, the Plotly spline                       | No selection, no arrows, no spline smoothing                                                             |
| `ScatterPlotInteractive`                  | `tooltip.content`, `tooltip.enabled`                                                  | The tooltip always shows `tooltip.fields`                                                                |
| `ScatterPlotInteractive`                  | `showColorBar`                                                                        | A continuous colour always shows its legend                                                              |
| `ScatterPlotInteractive`                  | A named `colorMapping.colorScale` (a string)                                          | The kit's diverging ramp. A list of stops is still drawn as given                                        |
| `ScatterPlotInteractive`                  | `shapeMapping.categoryShapes`                                                         | ts-lib-viz picks the glyph for each category                                                             |
| `ScatterPlotInteractive`                  | A `categorical` `sizeMapping` (`categorySizes`), `sizeMapping.min`, `sizeMapping.max` | Every point at the default size; a continuous size spans the data's own range                            |
| `PlateMap`                                | `regions[].fillColor`                                                                 | Region outlines are drawn, fills are not                                                                 |
| `PlateMap`                                | `markerShape` other than `circle` or `square`                                         | Wells draw as points, so only those two shapes are drawn                                                 |
| `LinePlot`                                | A series' `symbol`                                                                    | Every marker is a circle                                                                                 |
| `ScatterPlot`                             | A series' `symbol` and `size`                                                         | Circles at `markerSize`; the `stacked` variant gives each series its own glyph                           |
| `Histogram`                               | A series' `autobinx`, `opacity`, `lineWidth`; the chart's `bargap`                    | One shared bin grid (from `xbins` when stated), solid bars, a 2px fitted curve, ts-lib-viz's bar spacing |
| `PieChart`                                | `rotation`                                                                            | The default start angle                                                                                  |

`PlateMap` also draws its x-axis title under the plate rather than above it, and places its colour bar on the edge `legendConfig.position` names.

### Other changes you may notice

- **A chart's `height` is the whole figure,** title and legend included, as it was in 1.1.x. A chart
  without a `height` still fills its container. A chart too short for its own title and legend keeps
  a 48px plot and runs past its box.
- **The kit's typeface is Inter Tight** instead of Inter. It is the narrower cut, so the same text
  sets slightly narrower. Column widths in dense tables and filter lists can shift, so check any
  layout you tuned to the old widths.
- **React 18.2+ is supported** alongside React 19. Nothing changes for React 19 apps.
- **Prefer `Chart` in new code.** The chart components (`LinePlot`, `Histogram` and the rest) keep
  their names and props and render through `Chart`. They and the Plotly peer are planned for removal
  in 2.0. See [Charts: one `Chart` component](#charts-one-chart-component).

## Charts: one `Chart` component

Every chart the kit draws is available from one component, `Chart`. Pick the chart with `type` and pass the props that chart documents:

```tsx
<Chart type="histogram" dataSeries={[{ name: "Peaks", x: heights }]} title="Peak heights" />
<Chart type="plateMap" data={wells} plateFormat="384" title="Screen" />
```

The chart components (`LinePlot`, `Histogram`, `PlateMap`, and the rest) are still exported with the same props. Each one renders
through `Chart`, so nothing you already use changes. Prefer `Chart` in new code.

| `type`                                                          | Component it renders              | Differences from the Plotly charts                                                              |
| --------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| `line`, `area`, `bar`, `histogram`, `boxplot`, `scatter`, `pie` | `LinePlot`, `AreaPlot`, and so on | Some props have no ts-lib-viz equivalent and are ignored; see each component's JSDoc            |
| `scatterInteractive`                                            | `ScatterPlotInteractive`          | `tooltip.content`, `tooltip.enabled`, `showColorBar` and `colorMapping.colorScale` are ignored  |
| `chromatogram`, `stackedChromatogram`, `electropherogram`       | `Chromatogram`, and so on         | Click and hover selection, annotation arrows and the Plotly spline are not supported            |
| `plateMap`                                                      | `PlateMap`                        | One point per well. Region fills, the x-axis title position and the colour-bar placement differ |

Plotly is still needed only by `ChartTooltip`, a public export that reads Plotly hover events. It and the Plotly peer go with the 2.0 removal.

## Migrating from v0.7.x to v1.0.0

> **Jira:** [SW-2244](https://tetrascience.atlassian.net/browse/SW-2244) (renames) ·
> [SW-2007](https://tetrascience.atlassian.net/browse/SW-2007) (optional peers, per-component entries) ·
> [SW-1917](https://tetrascience.atlassian.net/browse/SW-1917) (deprecated removals)

v1.0.0 is the first stable major. Three things break, in rough order of how likely they are to hit you:

1. **Chart components were renamed** — every `*Graph` name is gone.
2. **Heavy dependencies are no longer installed for you** — they are optional peers you install per feature.
3. **Four components were removed** — two deliberately deprecated, two with no successor.

Nothing else in the public API changed. React 19, Node 18+ and the TDP v4.x requirement are unchanged.

### Upgrade checklist

```bash
# 1. Upgrade
yarn add @tetrascience-npm/tetrascience-react-ui@^1.0.0

# 2. Install only the optional peers your app actually uses (see table below)
yarn add @tetrascience-npm/ts-lib-viz          # if you render any chart
yarn add plotly.js-dist                        # if you use ChartTooltip
yarn add @streamdown/math @streamdown/mermaid  # if you import from the package root (see note)
yarn add @rdkit/rdkit                          # if you use MoleculeStructure

# 3. Rename chart imports (see table below), then typecheck — TypeScript finds the rest
npx tsc --noEmit
```

### 1. Renamed components

| v0.7.0              | v1.0.0                | Notes                                          |
| ------------------- | --------------------- | ---------------------------------------------- |
| `AreaGraph`         | `AreaPlot`            | Props unchanged                                |
| `BarGraph`          | `BarChart`            | Props unchanged                                |
| `Boxplot`           | `BoxPlot`             | Capital `P` — props unchanged                  |
| `LineGraph`         | `LinePlot`            | Props unchanged                                |
| `ScatterGraph`      | `ScatterPlot`         | Props unchanged                                |
| `ChromatogramChart` | `StackedChromatogram` | The single-trace `Chromatogram` keeps its name |

Exported prop types follow the component name (`AreaGraphProps` → `AreaPlotProps`, and so on).

TypeScript flags all of these with a suggestion, so a `tsc --noEmit` pass after the upgrade is the
fastest way to find every call site:

```
TS2724: no exported member named 'Boxplot'. Did you mean 'BoxPlot'?
```

### 2. Removed components

| v0.7.0     | Replacement                                                                          | Why                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `Drawer`   | `Sheet`                                                                              | Long deprecated ([SW-1917](https://tetrascience.atlassian.net/browse/SW-1917))                               |
| `InputOTP` | `Input` (or your own composition)                                                    | Long deprecated ([SW-1917](https://tetrascience.atlassian.net/browse/SW-1917))                               |
| `DotPlot`  | **None.** Closest is `ScatterPlot`                                                   | Dropped in the chart cleanup ([SW-2244](https://tetrascience.atlassian.net/browse/SW-2244)) — see note below |
| `Heatmap`  | **None.** Closest is `PlateMap` for plate-shaped data, otherwise ts-lib-viz directly | Dropped in the chart cleanup ([SW-2244](https://tetrascience.atlassian.net/browse/SW-2244)) — see note below |

`DotPlot` and `Heatmap` have no drop-in successor, and unlike `Drawer`/`InputOTP` they were never
formally deprecated — they disappeared as part of a Storybook rename cleanup. Whether that removal
was intended is still being confirmed under
[SW-2472](https://tetrascience.atlassian.net/browse/SW-2472); this guide will be updated with the
decision. If you depend on either, pin to `0.7.x` while you port and tell the UI kit team — that
demand is exactly what the decision turns on.

These two produce a bare `TS2305: no exported member` with no suggestion, which is how you can tell a
removal from a rename.

### 3. New in v1.0.0

| Component                | Area     | Notes                                                 |
| ------------------------ | -------- | ----------------------------------------------------- |
| `Electropherogram`       | charts   | New scientific visualisation                          |
| `ScatterPlotInteractive` | charts   | Selection/brushing scatter; was internal-only before  |
| `MoleculeStructure`      | composed | SMILES → 2D structure. **Needs extra setup — see §5** |
| `TetraMoleculeIcon`      | ui       | Icon primitive                                        |
| `AssistantLayout`        | composed | Dockable AI assistant panel                           |
| `TopBar`, `UserMenu`     | composed | Extracted from `DataAppShell`, now usable standalone  |

`DataAppShell` also gained `PrimaryNav`, `SecondaryNav` and `RightPanel` subcomponents.

### 4. Optional peer dependencies

Heavy dependencies are no longer regular dependencies — installing the kit no longer drags Plotly,
RDKit or the markdown plugin stack into your `node_modules`. Install what you use:

| You use…                                                                         | Install                                                          |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `Chart` or any `charts/` component                                               | `@tetrascience-npm/ts-lib-viz`                                   |
| `ChartTooltip`                                                                   | `plotly.js-dist`                                                 |
| `MessageResponse` / `Reasoning` (AI markdown)                                    | `@streamdown/math`, `@streamdown/mermaid`                        |
| `MoleculeStructure`                                                              | `@rdkit/rdkit` (**plus a served WASM — see §5**)                 |
| **Any import from the package root** (`@tetrascience-npm/tetrascience-react-ui`) | `@streamdown/math`, `@streamdown/mermaid` — see the caveat below |
| `/server` Athena provider                                                        | `@aws-sdk/client-athena`                                         |
| `/server` Snowflake provider                                                     | `snowflake-sdk`                                                  |
| `/server` Databricks provider                                                    | `@databricks/sql`                                                |

> **Caveat — root-entry imports need the streamdown peers regardless of what you use.**
> The AI markdown plugins are only ever reached through a dynamic import, but a dynamic-import target
> is still part of the bundler's module graph, and its _named_ static imports must resolve. With
> `@streamdown/math` absent, a root-entry build fails even if your only kit import is `AreaPlot`:
>
> ```
> dist/components/ai/streamdown-plugins.js (2:9): "math" is not exported by
> "__vite-optional-peer-dep:@streamdown/math:@tetrascience-npm/tetrascience-react-ui"
> ```
>
> Two ways out: install the two packages, or import via per-component subpaths (§6), which sidesteps
> the barrel entirely. This fails loudly at build time, so it can never reach production silently.
> Tracked in [SW-2472](https://tetrascience.atlassian.net/browse/SW-2472).

A missing peer that _is_ only reached dynamically — `@tetrascience-npm/ts-lib-viz` for the charts,
`plotly.js-dist` for `ChartTooltip` — does **not** fail the build. Under Vite/Rollup it resolves to a
stub and surfaces at runtime as a console error from the loader
(`Failed to load '@tetrascience-npm/ts-lib-viz' …`), with the chart staying an empty box of its own
size. If your charts render blank after upgrading, check that `@tetrascience-npm/ts-lib-viz` is installed.

### 5. `MoleculeStructure` also needs the RDKit WASM served

Installing `@rdkit/rdkit` is **not sufficient**. RDKit is a ~6.6 MB WebAssembly module that the
package does not place anywhere your app serves it, so the loader's fetch for `RDKit_minimal.wasm`
falls through to your dev server's SPA fallback and returns `index.html`. The component then renders
its `errorContent` — by default the text **"Invalid structure"** — for a perfectly valid SMILES.

Point the loader at a served copy once, at app startup:

```ts
import { configureRDKit } from "@tetrascience-npm/tetrascience-react-ui";

// Option A — let your bundler emit and fingerprint it (Vite):
import wasmSrc from "@rdkit/rdkit/dist/RDKit_minimal.wasm?url";
configureRDKit({ wasmSrc });

// Option B — copy node_modules/@rdkit/rdkit/dist/RDKit_minimal.wasm into public/
configureRDKit({ wasmSrc: "/RDKit_minimal.wasm" });
```

Verify it worked: the network request for `RDKit_minimal.wasm` should return
`Content-Type: application/wasm` and ~6.9 MB, not `text/html` and a few hundred bytes.

> **Diagnosing:** "Invalid structure" currently means _either_ a bad SMILES _or_ RDKit failing to
> load. If a SMILES you trust renders as invalid, suspect the WASM first. Splitting these two
> messages is tracked in [SW-2472](https://tetrascience.atlassian.net/browse/SW-2472).

### 6. Per-component imports (new, optional)

Every root export now also ships at its own subpath. Nothing you have breaks — the root barrel still
works — but subpath imports cut what your bundler and Jest have to evaluate, and they avoid the
streamdown caveat in §4 entirely.

```ts
// Root barrel — still supported
import { Button, AreaPlot } from "@tetrascience-npm/tetrascience-react-ui";

// Per-component — smaller graph, no optional-peer pull-through
import { Button } from "@tetrascience-npm/tetrascience-react-ui/ui/button";
import { AreaPlot } from "@tetrascience-npm/tetrascience-react-ui/charts/AreaPlot";
```

Subpath shape follows the source tree: `./ui/<kebab-case>`, `./composed/<PascalCase>`,
`./charts/<PascalCase>`, `./ai/<kebab-case>`, `./utils/colors`, `./lib/shiki`.

QE measured a subpath-only consumer building at 90.70 kB with zero optional peers installed, against
a 114.68 kB main chunk for a root-barrel consumer (both with Plotly code-split into its own lazy
chunk). Your numbers will differ with how much of the kit you use.

### Known issues in v1.0.0

Found by QE review after the tag was cut, tracked in
[SW-2472](https://tetrascience.atlassian.net/browse/SW-2472). None block adoption. The first two
are fixed in v1.1.0 ([#198](https://github.com/tetrascience/ts-lib-ui-kit/pull/198),
[#226](https://github.com/tetrascience/ts-lib-ui-kit/pull/226)); the workarounds below apply to v1.0.x.

| Issue                                                                                                                                                                                            | Impact                                                                                                                                                       | Workaround                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `./ui/progress` and `./ui/snippet` resolve **types but no runtime module** — `dist/components/ui/` has 54 `.d.ts`, `dist/ui/` has 53 `.js`. An import typechecks clean and then fails the build. | Neither component is exported from the root barrel either (nor was `progress` in v0.7.0), so nothing regressed — but the subpath makes them look importable. | Don't import them. Use your own progress/snippet component until they are either built or de-advertised. |
| Root-entry builds require the streamdown peers (§4).                                                                                                                                             | Build fails loudly; nothing ships broken.                                                                                                                    | Install the two packages, or use subpath imports.                                                        |
| `MoleculeStructure` reports a WASM load failure as "Invalid structure" (§5).                                                                                                                     | Misleading — points at your input rather than at the asset.                                                                                                  | Configure `wasmSrc`; pass a custom `errorContent` if you want to distinguish.                            |
| A missing `plotly.js-dist` does not fail the build under Vite/Rollup, contrary to what the loader's source comment used to claim.                                                                | Charts silently don't render; the loader logs an error at runtime.                                                                                           | Install `plotly.js-dist` whenever you use charts.                                                        |

---

# Migration Guide: ts-lib-ui-kit v2 (shadcn/Radix UI)

> **Jira:** [SW-1430](https://tetrascience.atlassian.net/browse/SW-1430) — Define migration strategy for component layers

## Overview

The UI kit has been migrated from a custom atom/molecule/organism architecture with SCSS to **shadcn (Radix UI)** components with **Tailwind CSS**. This guide covers all breaking changes and how to update your imports.

## Folder Architecture Changes

| Before                                          | After                                        |
| ----------------------------------------------- | -------------------------------------------- |
| `atoms/`                                        | `ui/` (shadcn primitives)                    |
| `molecules/`                                    | `composed/` (TetraScience compositions)      |
| `organisms/`                                    | `composed/` + `charts/`                      |
| SCSS modules                                    | Tailwind CSS + CSS variables                 |
| Custom ThemeProvider                            | Tailwind CSS variables (oklch)               |
| `@atoms/`, `@molecules/`, `@organisms/` aliases | `@/components/ui/`, `@/components/composed/` |

## Import Path Changes

All imports still come from the package root — no deep imports needed:

```ts
// Before
import { Button, Badge, Card } from "@tetrascience-npm/tetrascience-react-ui";

// After (same — re-exported from package root)
import { Button, Badge, Card } from "@tetrascience-npm/tetrascience-react-ui";
```

**Internal path aliases changed (repo contributors only)**  
If you are working _inside this repository_ and were using the old `@atoms/@molecules/@organisms` aliases, use the new `@/components/...` aliases instead.  
**Note:** These `@/` aliases are **not** available to consuming applications; external apps should continue to import only from the package root (as in the example above), not via deep paths.

```ts
import { Button } from "@/components/ui/button";
import { Table } from "@/components/ui/table";
```

## Component Migration Matrix

### Atoms → UI Components (Replaced)

| Old (Atom)        | New (UI)                                          | Notes                             |
| ----------------- | ------------------------------------------------- | --------------------------------- |
| `Badge`           | `Badge`                                           | New variant API via CVA           |
| `Button`          | `Button`                                          | New variant/size props via CVA    |
| `ButtonControl`   | `Toggle`                                          | Renamed                           |
| `Card`            | `Card`, `CardHeader`, `CardContent`, `CardFooter` | Compound component pattern        |
| `Checkbox`        | `Checkbox`                                        | Radix-based, new API              |
| `CodeEditor`      | `CodeEditor`                                      | Monaco wrapper (custom)           |
| `Dropdown`        | `DropdownMenu` / `Select` / `ComboBox`            | Split into specific components    |
| `ErrorAlert`      | `Alert`                                           | Use `variant="destructive"`       |
| `Icon`            | Lucide icons                                      | Use `lucide-react` directly       |
| `Input`           | `Input`                                           | Simplified API                    |
| `Label`           | `Label`                                           | Radix-based                       |
| `MarkdownDisplay` | —                                                 | Removed (handle in consuming app) |
| `MenuItem`        | `DropdownMenuItem`                                | Part of DropdownMenu compound     |
| `Modal`           | `Dialog`                                          | Radix Dialog                      |
| `PopConfirm`      | `AlertDialog`                                     | Radix AlertDialog                 |
| `SupportiveText`  | `Field`                                           | Use Field wrapper for form hints  |
| `Tab`             | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`  | Compound component                |
| `TableCell`       | `TableCell`                                       | Part of Table compound            |
| `TableHeaderCell` | `TableHead`                                       | Part of Table compound            |
| `Textarea`        | `Textarea`                                        | Simplified API                    |
| `Toast`           | `Sonner`                                          | Uses sonner library               |
| `Toggle`          | `Toggle` / `Switch`                               | Two components available          |
| `TDPLink`         | `tdp-link`                                        | Moved to composed                 |
| `Tooltip`         | `Tooltip`, `TooltipTrigger`, `TooltipContent`     | Compound component                |

### Molecules → Composed / UI Components

| Old (Molecule)           | New Location                      | Notes                         |
| ------------------------ | --------------------------------- | ----------------------------- |
| `AppHeader`              | `composed/AppHeader`              | Restructured                  |
| `AssistantModal`         | `composed/AssistantModal`         | Restructured                  |
| `ButtonControlGroup`     | `ButtonGroup` (ui)                | Renamed                       |
| `CardSidebar`            | —                                 | Removed (use Card + Sidebar)  |
| `CodeScriptEditorButton` | `composed/CodeScriptEditorButton` | Moved                         |
| `FormField`              | `Field` (ui)                      | Renamed, simplified           |
| `LaunchContent`          | `composed/LaunchContent`          | Moved                         |
| `Menu`                   | `DropdownMenu` / `MenuBar` (ui)   | Use shadcn menus              |
| `Navbar`                 | `composed/Navbar`                 | Moved                         |
| `ProtocolConfiguration`  | `composed/ProtocolConfiguration`  | Moved                         |
| `ProtocolYamlCard`       | `composed/ProtocolYamlCard`       | Moved                         |
| `PythonEditorModal`      | `composed/PythonEditorModal`      | Moved                         |
| `SelectField`            | `Select` + `Field` (ui)           | Compose from primitives       |
| `Sidebar`                | `composed/Sidebar`                | Moved                         |
| `Table`                  | `Table` (ui)                      | shadcn compound component     |
| `TabGroup`               | `Tabs` (ui)                       | Use shadcn Tabs               |
| `ToastManager`           | `Sonner` (ui)                     | Use `<Toaster />` from sonner |

### Organisms → Composed / Charts

| Old (Organism)       | New Location         | Notes                                         |
| -------------------- | -------------------- | --------------------------------------------- |
| `AppLayout`          | `composed/AppLayout` | Moved                                         |
| `Main`               | `composed/Main`      | Moved (includes MainHeader, MainNavbar, etc.) |
| `TdpSearch`          | `composed/TdpSearch` | Moved                                         |
| `TaskScripts`        | —                    | Removed                                       |
| All chart components | `charts/`            | Moved to dedicated folder                     |

## New Components (No Old Equivalent)

These shadcn components are new additions with no prior equivalent:

| Component           | Description                 |
| ------------------- | --------------------------- |
| `Accordion`         | Expandable content sections |
| `AlertDialog`       | Confirmation dialogs        |
| `AspectRatio`       | Maintain aspect ratios      |
| `Avatar`            | User avatars                |
| `Breadcrumb`        | Navigation breadcrumbs      |
| `Calendar`          | Date picker calendar        |
| `Carousel`          | Image/content carousel      |
| `Collapsible`       | Collapsible content         |
| `ComboBox`          | Searchable select           |
| `Command`           | Command palette (cmdk)      |
| `ContextMenu`       | Right-click menus           |
| `HoverCard`         | Hover info cards            |
| `InputGroup`        | Input with addons           |
| `Item`              | Generic list item           |
| `KBD`               | Keyboard shortcut display   |
| `NavigationMenu`    | Navigation menus            |
| `RadioGroup`        | Radio button groups         |
| `ResizablePanel`    | Resizable layouts           |
| `ScrollArea`        | Custom scroll containers    |
| `Separator`         | Visual dividers             |
| `Sheet`             | Side panel overlay          |
| `Skeleton`          | Loading placeholders        |
| `Slider`            | Range slider                |
| `Spinner`           | Loading spinner             |
| `TetraScience Icon` | Company brand icon          |

## Styling Migration

### Before: SCSS

```scss
// Old: Component-level SCSS files
.ts-button {
  background-color: $primary-color;
  padding: $spacing-md;
  border-radius: $radius-sm;
}
```

### After: Tailwind CSS

```tsx
// New: Tailwind utility classes + CVA variants
const buttonVariants = cva("inline-flex items-center justify-center rounded-md", {
  variants: {
    variant: {
      default: "bg-primary text-primary-foreground",
      destructive: "bg-destructive text-destructive-foreground",
      outline: "border border-input bg-background",
    },
    size: {
      default: "h-10 px-4 py-2",
      sm: "h-9 rounded-md px-3",
      lg: "h-11 rounded-md px-8",
    },
  },
});
```

### Theme Variables

Theme is now controlled via CSS variables instead of the old `ThemeProvider`:

```css
/* Old: ThemeProvider with JS theme object */
/* New: CSS variables in index.css */
:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  /* ... */
}
```

## Removed Exports

The following exports no longer exist:

- `ThemeProvider`, `defaultTheme`, `ThemeProviderProps`, `Theme`, `ThemeColors`, etc.
- `MarkdownDisplay`, `MarkdownDisplayProps`
- `TaskScripts`
- `CardSidebar`, `CardSidebarProps`
- `SelectField`, `SelectFieldProps` (use `Select` + `Field` instead)
- `ToastManager`, `ToastManagerProps` (use `Sonner`/`Toaster` instead)
- All `*Props` type exports are now co-located with components (still importable from root)

## Dependencies

### Added

- `radix-ui` — Core UI primitives
- `tailwindcss` + `tailwind-merge` — Styling
- `class-variance-authority` — Component variants
- `lucide-react` — Icons
- `sonner` — Toast notifications
- `cmdk` — Command palette
- `embla-carousel-react` — Carousel
- `react-day-picker` + `date-fns` — Calendar
- `react-resizable-panels` — Resizable layouts

### Removed

- All SCSS/Sass dependencies
- Custom theme system
- Old icon SVG assets

## Quick Start

```tsx
import { Button, Card, CardHeader, CardContent, Input, Label } from "@tetrascience-npm/tetrascience-react-ui";

function MyForm() {
  return (
    <Card>
      <CardHeader>My Form</CardHeader>
      <CardContent>
        <Label htmlFor="name">Name</Label>
        <Input id="name" placeholder="Enter name" />
        <Button variant="default" size="sm">
          Submit
        </Button>
      </CardContent>
    </Card>
  );
}
```
