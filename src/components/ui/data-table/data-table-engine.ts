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
 * The engine refuses a few column set-ups at build, where it would sort by
 * other rules than TanStack (a custom `sortFn`, for one). `engineSupports`
 * reports that, and the DataTable then keeps such a table on TanStack's own row
 * models.
 *
 * Nothing in this file is part of the kit's public types: a consumer's
 * `DataTableInstance` is typed by the features in `data-table.tsx`.
 */
import {
  type PaginationState,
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
  specFromTable,
  UnsupportedSpecError,
} from "@tetrascience-npm/ts-lib-tesseract-tables/tanstack";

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

/**
 * Whether every value under `key` is absent or of one type among string, number
 * and boolean. The engine stores such a column whole and its text is
 * `String(value)`, which is what the filter compares. A column that mixes
 * types, or holds dates, arrays or objects, is filtered before the engine.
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
    if (keys.has(condition.columnId) && isPlainKey(data, condition.columnId)) predicates.push(predicateFor(condition));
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
    const project = () => {
      const source = t.getSource();
      const { sort, predicates } = specFromTable(table);
      const filters = (t.atoms.enginePredicates?.get() as readonly EnginePredicate[] | undefined) ?? NO_PREDICATES;
      const spec: EngineQuery = { sort, predicates: [...predicates, ...filters], groupBy: null, adjusted: true };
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

/** The last answer per table, for the data and columns it was given then. */
const supported = new WeakMap<object, { data: unknown; columns: unknown; answer: boolean }>();

/**
 * Whether the engine answers this table as TanStack would: false when it
 * refuses the columns (a custom `sortFn`, a text sort function on text,
 * `invertSorting`, `sortUndefined: "first"`, or a sortable column of arrays or
 * objects). Builds the engine's source, which later reads reuse. The answer is
 * kept until the table's data or columns change, so a refused table does not
 * build a source on each render.
 */
function engineSupports(table: object): boolean {
  const { data, columns } = (table as EngineTable).options;
  if (refusedByDefinition(columns)) return false;
  const last = supported.get(table);
  if (last?.data === data && last.columns === columns) return last.answer;
  let answer = true;
  try {
    (table as SourceApi).getSource();
  } catch (error) {
    if (!(error instanceof UnsupportedSpecError)) throw error;
    answer = false;
  }
  supported.set(table, { data, columns, answer });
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
  return useTable({
    ...(options as Omit<EngineOptions, "features" | "state">),
    features: engineFeatures,
    // Manual mode: TanStack keeps the sort state and the engine answers it.
    manualSorting: true,
    state: { ...(state as EngineOptions["state"]), ...engineState },
  }) as unknown as TInstance;
}

export { ALL_ROWS, engineSupports, splitFilters, useEngineTable };
export type { EngineFilterCondition, EnginePredicate };
