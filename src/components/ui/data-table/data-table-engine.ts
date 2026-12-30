/**
 * The DataTable's engine path (UXT-473): a TanStack Table v9 table in manual
 * mode whose sort, filter and select-all run on the tesseract-tables engine.
 *
 * `sourceFeature` (the engine's TanStack adapter) loads `data` into a columnar
 * source and projects the table's sort state. `dataTableEngineFeature`, defined
 * here and registered after it, adds what the DataTable needs on top:
 *
 * - the kit's own `FilterCondition` rows, as engine predicates in the same
 *   projection, so the engine's select-all covers exactly the rows shown;
 * - page maths from the engine's matched row count;
 * - the full row models (`getSortedRowModel()` and its neighbours), which keep
 *   their meaning from before the engine while `getRowModel()` holds only the
 *   rows on screen;
 * - the page reset TanStack's own sorted row model does on a new sort.
 *
 * Only a large sortable table takes this path (`engineWants`): the engine
 * orders text and empty values by its own rules, and a table TanStack sorts
 * within a frame keeps the order it had in v1.2.x. The engine also refuses a
 * few column set-ups at build, where it would sort by other rules than
 * TanStack (a custom `sortFn`, for one). `engineSupports` reports that, and
 * the DataTable keeps such a table on TanStack's own row models too.
 *
 * Nothing in this file is part of the kit's public types: a consumer's
 * `DataTableInstance` is typed by the features in `data-table.tsx`.
 */
import {
  type PaginationState,
  type RowSelectionState,
  type SortingState,
  type Row,
  type RowData,
  type RowModel,
  type Table,
  type TableFeature,
  type TableFeatures,
  type TableOptions,
  assignTableAPIs,
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  constructRow,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  type FilterRule,
  type RowWindow,
  type Table_Source,
  createSourceRowModel,
  sourceFeature,
  UnsupportedSpecError,
} from "@tetrascience-npm/ts-lib-tesseract-tables/tanstack";
import { useMemo } from "react";

/** The shape of a DataTable filter row, as `data-table.tsx` declares it. */
interface EngineFilterCondition {
  columnId: string;
  operator: "contains" | "equals" | "not_equals" | "starts_with" | "ends_with" | "is_empty" | "is_not_empty";
  value: string;
}

/** An engine predicate, as the adapter's filter rules build them. */
type EnginePredicate = ReturnType<FilterRule["predicate"]>;

type SourceApi = Table_Source<TableFeatures, RowData>;
type EngineSource = ReturnType<SourceApi["getSource"]>;
type EngineProjection = ReturnType<SourceApi["getProjection"]>;
type EngineQuery = Parameters<EngineSource["project"]>[0];
type EngineSort = EngineQuery["sort"];
type AnyRow = Row<TableFeatures, RowData>;
type AnyRowModel = RowModel<TableFeatures, RowData>;

declare module "@tanstack/react-table" {
  interface Plugins {
    dataTableEngineFeature: TableFeature;
  }
  interface TableState_FeatureMap {
    dataTableEngineFeature: { enginePredicates: readonly EnginePredicate[] };
  }
}

/** A row window that holds every row: the DataTable without pagination draws them all. */
const ALL_ROWS: Readonly<RowWindow> = Object.freeze({ start: 0, size: Number.MAX_SAFE_INTEGER });

const NO_PREDICATES: readonly EnginePredicate[] = Object.freeze([]);

const NO_SELECTION: RowSelectionState = Object.freeze({});

// ---------------------------------------------------------------------------
// Filter conditions as engine predicates
// ---------------------------------------------------------------------------

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * One filter row as the predicate that answers it by `applyFilterCondition`'s
 * rules: both sides trimmed, case ignored, and an absent cell read as empty
 * text. The engine's regex test never matches an absent cell, which is what an
 * empty string does against every pattern here that holds a value.
 */
function predicateFor({ columnId: field, operator, value }: EngineFilterCondition): EnginePredicate {
  const text = value.trim().replaceAll(REGEX_SPECIAL, String.raw`\$&`);
  const matching = (pattern: string): EnginePredicate => ({ kind: "regex", field, pattern, caseInsensitive: true });
  const empty: EnginePredicate = { kind: "or", of: [{ kind: "null", field }, matching(String.raw`^\s*$`)] };
  switch (operator) {
    case "contains":
      return matching(text);
    case "equals":
      return matching(String.raw`^\s*${text}\s*$`);
    case "not_equals":
      return { kind: "not", of: matching(String.raw`^\s*${text}\s*$`) };
    case "starts_with":
      return matching(String.raw`^\s*${text}`);
    case "ends_with":
      return matching(String.raw`${text}\s*$`);
    case "is_empty":
      return empty;
    case "is_not_empty":
      return { kind: "not", of: empty };
    default: {
      const _exhaustive: never = operator;
      void _exhaustive;
      return { kind: "and", of: [] };
    }
  }
}

/** Whether a filter row filters at all: a value, or an operator that takes none. */
function isActive(condition: EngineFilterCondition): boolean {
  return Boolean(
    condition.columnId &&
    condition.operator &&
    (condition.value.trim() !== "" || condition.operator === "is_empty" || condition.operator === "is_not_empty"),
  );
}

/** Per data array, whether each key's values are text the engine reads as the filter does. */
const plainKeys = new WeakMap<object, Map<string, boolean>>();

/** A character outside ASCII, where a regex's case folding and `toLowerCase()` can disagree. */
const NON_ASCII = /[\u0080-\uFFFF]/;

/**
 * Whether every value under `key` is absent or of one type among ASCII
 * strings, numbers and booleans. The engine stores such a column whole and its
 * text is `String(value)`, which is what the filter compares. A column that
 * mixes types, or holds dates, arrays or objects, is filtered before the
 * engine. So is text outside ASCII: the kit's filter compares lower-cased
 * text, and the engine's case-insensitive regex folds some letters otherwise
 * (`"İ"` lower-cases to an `i` and a combining dot, which the regex `i` does
 * not match; `"ς"` and `"σ"` match each other in the regex alone).
 */
function isPlainKey(data: readonly RowData[], key: string): boolean {
  let known = plainKeys.get(data);
  if (!known) plainKeys.set(data, (known = new Map()));
  let plain = known.get(key);
  if (plain === undefined) {
    let kind: string | undefined;
    plain = data.every((row) => {
      const value = (row as Record<string, unknown> | null)?.[key];
      if (value === null || value === undefined) return true;
      const type = typeof value;
      if (type !== "string" && type !== "boolean" && !(type === "number" && Number.isFinite(value))) return false;
      if (type === "string" && NON_ASCII.test(value as string)) return false;
      kind ??= type;
      return kind === type;
    });
    known.set(key, plain);
  }
  return plain;
}

/** Keys the engine stores under their own name: accessor-key columns, read straight off the row. */
function storedKeys(columns: readonly object[]): Set<string> {
  const keys = new Set<string>();
  for (const column of columns) {
    const def = column as {
      accessorKey?: unknown;
      accessorFn?: unknown;
      id?: unknown;
      meta?: { sourceField?: unknown };
    };
    const key = def.accessorKey;
    if (typeof key !== "string" || key.includes(".") || def.accessorFn) continue;
    if ((def.id !== undefined && def.id !== key) || def.meta?.sourceField === false) continue;
    keys.add(key);
  }
  return keys;
}

interface EngineFilters<TCondition> {
  /** The filter rows the engine answers. */
  predicates: readonly EnginePredicate[];
  /** The filter rows applied to `data` before it reaches the engine. */
  rest: TCondition[];
}

/** The filters of a table that is not on the engine. */
const NO_ENGINE_FILTERS: EngineFilters<never> = Object.freeze({ predicates: NO_PREDICATES, rest: [] });

/**
 * Splits the active filter rows into those the engine answers and the rest. A
 * row is the engine's when its column is stored under the row's own key and
 * holds plain values; any other is applied in JavaScript first, by the same
 * rules, so the rows shown are the same either way.
 */
function splitFilters<TCondition extends EngineFilterCondition>(
  data: readonly RowData[],
  columns: readonly object[],
  filters: readonly TCondition[],
): EngineFilters<TCondition> {
  const active = filters.filter(isActive);
  if (active.length === 0) return { predicates: NO_PREDICATES, rest: [] };
  const keys = storedKeys(columns);
  const predicates: EnginePredicate[] = [];
  const rest: TCondition[] = [];
  for (const condition of active) {
    const engines =
      keys.has(condition.columnId) && !NON_ASCII.test(condition.value) && isPlainKey(data, condition.columnId);
    if (engines) predicates.push(predicateFor(condition));
    else rest.push(condition);
  }
  return { predicates, rest };
}

// ---------------------------------------------------------------------------
// dataTableEngineFeature
// ---------------------------------------------------------------------------

/** What the feature reads off the table it is registered on. */
interface EngineTable extends SourceApi {
  options: { data: readonly RowData[]; columns: readonly object[]; rowCount?: number; pageCount?: number };
  atoms: Partial<Record<string, { get: () => unknown }>>;
  getRowId: (original: RowData, index: number) => string;
  getCoreRowModel: () => AnyRowModel;
  getAllLeafColumns: () => { id: string; getCanSort?: () => boolean }[];
  autoResetPageIndex: () => void;
  setPageIndex: (index: number) => void;
}

/**
 * The engine records each projection with `performance.measure`. Jest's jsdom
 * environment has `performance.now` but none of the User Timing API, and the
 * call would throw there on the first render of any DataTable. Where the method
 * is missing it becomes a no-op; a browser's own is never touched.
 */
function ensureUserTiming() {
  if (typeof performance.measure === "function") return;
  performance.measure = () => undefined as unknown as PerformanceMeasure;
}

/** A row model over `rows`, with its id lookup built on first use. */
function rowModelOf(rows: AnyRow[]): AnyRowModel {
  let byId: Record<string, AnyRow> | undefined;
  return {
    rows,
    flatRows: rows,
    get rowsById() {
      if (!byId) {
        byId = Object.create(null) as Record<string, AnyRow>;
        for (const row of rows) byId[row.id] = row;
      }
      return byId;
    },
  };
}

const dataTableEngineFeature: TableFeature = {
  getInitialState: (state) => ({ enginePredicates: NO_PREDICATES, ...state }),
  constructTableAPIs: (table) => {
    const t = table as unknown as EngineTable;
    const rowOwner = table as unknown as Table<TableFeatures, RowData>;
    // The adapter's core row model: Row objects for the row window alone.
    const windowRowModel = t.getCoreRowModel.bind(t);

    let projected: {
      source: EngineSource;
      data: readonly RowData[];
      key: string;
      /** The filters alone: which rows match, whatever their order. */
      matching: string;
      projection: EngineProjection;
    } | null = null;
    // The sort entries the engine answers: those on a column that exists and
    // can sort, which on an engine table means one the source stores. TanStack's
    // sorted row model drops the others the same way. `setSorting` takes any
    // id, and the sort state outlives a column that new `columns` leave out;
    // the adapter's own `specFromTable` throws for both.
    let sortable: { columns: unknown; ids: Set<string> } | null = null;
    const sortOf = (): EngineSort => {
      const sorting = (t.atoms.sorting?.get() as SortingState | undefined) ?? [];
      if (sorting.length === 0) return [];
      if (sortable?.columns !== t.options.columns) {
        const ids = new Set<string>();
        for (const column of t.getAllLeafColumns()) if (column.getCanSort?.()) ids.add(column.id);
        sortable = { columns: t.options.columns, ids };
      }
      const { ids } = sortable;
      return sorting.filter(({ id }) => ids.has(id)).map(({ id, desc }) => ({ field: id, desc }));
    };
    const project = () => {
      const source = t.getSource();
      // The DataTable registers neither of TanStack's filter features, so the
      // kit's own filter rows are the only predicates.
      const filters = (t.atoms.enginePredicates?.get() as readonly EnginePredicate[] | undefined) ?? NO_PREDICATES;
      const spec: EngineQuery = { sort: sortOf(), predicates: [...filters], groupBy: null, adjusted: true };
      const key = JSON.stringify(spec);
      if (projected?.source !== source || projected.key !== key) {
        // A new sort, filter or data array goes back to the first page, as
        // TanStack's sorted row model does. A rebuilt source alone (new column
        // definitions over the same data) does not.
        const reset = projected !== null && (projected.key !== key || projected.data !== t.options.data);
        ensureUserTiming();
        projected = {
          source,
          data: t.options.data,
          key,
          matching: JSON.stringify(spec.predicates),
          projection: source.project(spec, t.getEntity()),
        };
        if (reset) queueMicrotask(() => t.autoResetPageIndex());
      }
      return projected;
    };

    // Full row models. `getRowModel()` holds the window, so these build their
    // own Row objects, once per data row, and only when something asks.
    let rowsOf: { source: EngineSource; rows: (AnyRow | undefined)[] } | null = null;
    const rowAt = (index: number): AnyRow => {
      const source = t.getSource();
      if (rowsOf?.source !== source) rowsOf = { source, rows: [] };
      const original = t.options.data[index];
      return (rowsOf.rows[index] ??= constructRow(rowOwner, t.getRowId(original, index), original, index, 0));
    };
    // The rows in display order change with each sort. The rows in data order
    // change only with the data and the filters, so a sort leaves that model alone.
    let displayed: { projection: EngineProjection; model: AnyRowModel } | null = null;
    const inDisplayOrder = (): AnyRowModel => {
      const projection = t.getProjection();
      if (displayed?.projection !== projection) {
        const rows: AnyRow[] = [];
        for (const index of projection.order.subarray(0, projection.matched)) rows.push(rowAt(index));
        displayed = { projection, model: rowModelOf(rows) };
      }
      return displayed.model;
    };
    let stored: { source: EngineSource; matching: string; model: AnyRowModel } | null = null;
    const inDataOrder = (): AnyRowModel => {
      const { source, matching, projection } = project();
      const { order, matched } = projection;
      if (stored?.source !== source || stored.matching !== matching) {
        const rows: AnyRow[] = [];
        for (const index of Int32Array.from(order.subarray(0, matched)).sort()) rows.push(rowAt(index));
        stored = { source, matching, model: rowModelOf(rows) };
      }
      return stored.model;
    };

    // The selected row models, over the rows the filters show: a ticked row a
    // filter hides stays ticked in the selection state and out of these, as it
    // was when the table received only the filtered rows. Each is kept until
    // the selection or its source model changes, as TanStack memoizes its own,
    // so `rows` is a stable dependency for an effect.
    const nothingSelected = rowModelOf([]);
    const selectedOf = (source: () => AnyRowModel) => {
      let last: { selection: unknown; from: AnyRowModel; model: AnyRowModel } | null = null;
      return (): AnyRowModel => {
        const selection = (t.atoms.rowSelection?.get() as RowSelectionState | undefined) ?? NO_SELECTION;
        // Answered before the source model is read: that model builds a row
        // object for every matching row, which a "0 selected" label must not cost.
        if (!Object.values(selection).some(Boolean)) return nothingSelected;
        const from = source();
        if (last?.selection !== selection || last.from !== from) {
          last = { selection, from, model: rowModelOf(from.rows.filter((row) => selection[row.id])) };
        }
        return last.model;
      };
    };
    const selectedInDataOrder = selectedOf(inDataOrder);

    const pagination = () => t.atoms.pagination?.get() as PaginationState | undefined;
    const rowCount = () => t.options.rowCount ?? t.getMatchedRowCount();
    const pageCount = () => t.options.pageCount ?? Math.ceil(rowCount() / (pagination()?.pageSize ?? 10));
    const hasPageAfter = () => (pagination()?.pageIndex ?? 0) < pageCount() - 1;

    assignTableAPIs("dataTableEngineFeature", table, {
      table_getProjection: { fn: () => project().projection },
      // The stages before the page keep their meaning: every matching row, in
      // data order up to the sort and in display order after it.
      table_getCoreRowModel: { fn: inDataOrder },
      table_getPreFilteredRowModel: { fn: inDataOrder },
      table_getFilteredRowModel: { fn: inDataOrder },
      table_getPreGroupedRowModel: { fn: inDataOrder },
      table_getGroupedRowModel: { fn: inDataOrder },
      table_getPreSortedRowModel: { fn: inDataOrder },
      table_getSortedRowModel: { fn: inDisplayOrder },
      table_getPreExpandedRowModel: { fn: inDisplayOrder },
      table_getExpandedRowModel: { fn: inDisplayOrder },
      table_getPrePaginatedRowModel: { fn: inDisplayOrder },
      table_getPaginatedRowModel: { fn: windowRowModel },
      table_getSelectedRowModel: { fn: selectedInDataOrder },
      table_getFilteredSelectedRowModel: { fn: selectedInDataOrder },
      table_getGroupedSelectedRowModel: { fn: selectedOf(inDisplayOrder) },
      // TanStack's page maths counts the pre-paginated rows. The engine knows
      // the count without building them.
      table_getRowCount: { fn: rowCount },
      table_getPageCount: { fn: pageCount },
      table_getPageOptions: { fn: () => Array.from({ length: Math.max(0, pageCount()) }, (_, index) => index) },
      table_getCanNextPage: { fn: () => pageCount() === -1 || hasPageAfter() },
      table_getCanLastPage: { fn: () => Number.isFinite(pageCount()) && hasPageAfter() },
      table_lastPage: {
        fn: () => {
          const count = pageCount();
          if (Number.isFinite(count) && count > 0) t.setPageIndex(count - 1);
        },
      },
    });
  },
};

/**
 * The features of a DataTable on the engine: those of `dataTableFeatures`, with
 * the engine's source in place of TanStack's sorted and paginated row models.
 * Every sort function stays registered so `sortFn` names resolve; the engine
 * refuses the ones it would answer by other rules, and `engineSupports` reports it.
 */
const engineFeatures = tableFeatures({
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sourceFeature,
  dataTableEngineFeature,
  coreRowModel: createSourceRowModel(),
  sortFns,
});

/** Sort functions the engine answers by name: its own order for each type of value. */
const ENGINE_SORTS = new Set<unknown>([undefined, "auto", "basic", "datetime"]);

/**
 * Whether a column definition alone takes the table off the engine. The engine
 * refuses these when it builds its source, after copying the data in; reading
 * them off the definitions first spares a table that can never use the engine
 * that copy. It errs towards TanStack's row models, which sort every table.
 */
function refusedByDefinition(columns: readonly object[]): boolean {
  return columns.some((column) => {
    const def = column as {
      sortFn?: unknown;
      invertSorting?: boolean;
      sortUndefined?: unknown;
      enableSorting?: boolean;
      columns?: readonly object[];
    };
    if (def.columns) return refusedByDefinition(def.columns);
    if (def.enableSorting === false) return false;
    return (
      !ENGINE_SORTS.has(def.sortFn) ||
      def.invertSorting === true ||
      def.sortUndefined === "first" ||
      def.sortUndefined === -1
    );
  });
}

/**
 * Settings of the engine path. An object so that a test can lower `minRows`
 * and run a small table on the engine.
 */
const engineConfig = {
  /**
   * A table takes the engine only above this many rows. Below it TanStack
   * sorts within a frame, and the table keeps the sort order of v1.2.x, which
   * the engine's rules change for text and empty values. Above it the engine
   * is several times faster, and it skips the columnar copy of `data` that
   * a small table would pay for at mount and never earn back.
   */
  minRows: 10_000,
};

/**
 * Whether a table is one for the engine: more rows than `engineConfig.minRows`
 * and no column definition the engine refuses. Reads no row, so it is cheap
 * enough for every render.
 */
function engineWants(data: readonly RowData[], columns: readonly object[]): boolean {
  return data.length > engineConfig.minRows && !refusedByDefinition(columns);
}

/** Field types the engine stores a column of numbers or booleans under. */
const NUMERIC_TYPES = new Set<unknown>(["number", "integer", "boolean"]);

/**
 * Whether a sortable column of numbers or booleans is stored as text. The
 * engine reads a column's type from all of its values, so one stray value
 * (`"N/A"`, `Infinity`) among numbers makes the column text, and its numbers
 * would then sort by digit runs: `0.9` before `0.15`, `-3` before `-10`.
 */
function storesNumbersAsText(table: object): boolean {
  const t = table as EngineTable & { _source?: { raw?: ReadonlyMap<string, string> } };
  const raw = t._source?.raw;
  if (!raw) return false;
  const types = new Map<string, unknown>();
  for (const field of t.getEntity().fields as readonly { id: string; type?: unknown }[])
    types.set(field.id, field.type);
  return t.getAllLeafColumns().some((column) => {
    const kind = raw.get(column.id);
    if ((kind !== "number" && kind !== "boolean") || !column.getCanSort?.()) return false;
    return !NUMERIC_TYPES.has(types.get(column.id));
  });
}

/** The last answer per data array, for the columns it was given with then. */
const supported = new WeakMap<object, { columns: unknown; answer: boolean }>();

/**
 * Whether the engine answers this table as TanStack would: false when it
 * refuses the columns (a custom `sortFn`, a text sort function on text,
 * `invertSorting`, `sortUndefined: "first"`, or a sortable column of arrays or
 * objects), or when a sortable number column holds a value that is no finite
 * number. Builds the engine's source, which later reads reuse.
 *
 * The answer is kept per `data` array, until the columns change. The table
 * object is no key for it: `useTable` returns a new one whenever its options
 * or state change, and a refused build keeps no source, so a refused table
 * would copy its data into the engine again on every render.
 */
function engineSupports(table: object): boolean {
  const { data, columns } = (table as EngineTable).options;
  if (refusedByDefinition(columns)) return false;
  const last = supported.get(data);
  if (last?.columns === columns) return last.answer;
  let answer = true;
  try {
    (table as SourceApi).getSource();
    answer = !storesNumbersAsText(table);
  } catch (error) {
    if (!(error instanceof UnsupportedSpecError)) throw error;
    answer = false;
  }
  supported.set(data, { columns, answer });
  return answer;
}

type EngineOptions = TableOptions<typeof engineFeatures, RowData>;

/**
 * The DataTable's table on the engine. It takes the options and state the
 * DataTable builds for `dataTableFeatures`, which the engine's features accept
 * as they are, with the engine's own state beside them. The instance answers
 * every API of `dataTableFeatures`, so the caller names it by that type.
 */
function useEngineTable<TInstance>(
  options: object,
  state: object,
  engineState: { rowWindow: RowWindow; enginePredicates: readonly EnginePredicate[] },
): TInstance {
  // Memoized, as the caller memoizes its three arguments: `useTable` returns a
  // new `table` object whenever the options object changes.
  const tableOptions = useMemo(
    (): EngineOptions => ({
      ...(options as Omit<EngineOptions, "features" | "state">),
      features: engineFeatures,
      // Manual mode: TanStack keeps the sort state and the engine answers it.
      manualSorting: true,
      state: { ...(state as EngineOptions["state"]), ...engineState },
    }),
    [options, state, engineState],
  );
  return useTable(tableOptions) as unknown as TInstance;
}

export { ALL_ROWS, NO_ENGINE_FILTERS, engineConfig, engineSupports, engineWants, splitFilters, useEngineTable };
export type { EngineFilterCondition, EnginePredicate };
