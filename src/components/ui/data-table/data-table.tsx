"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToHorizontalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type CellData,
  type ColumnDef,
  type ColumnOrderState,
  type ColumnVisibilityState,
  type Header,
  type PaginationState,
  type ReactTable,
  type Row,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type TableFeatures,
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createPaginatedRowModel,
  createSortedRowModel,
  flexRender,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GripVerticalIcon,
} from "lucide-react";
import * as React from "react";

import {
  ALL_ROWS,
  NO_ENGINE_FILTERS,
  engineSupports,
  engineWants,
  splitFilters,
  useEngineTable,
} from "./data-table-engine";
import { DataTablePagination } from "./data-table-pagination";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isElementOfType, withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Module augmentation — column meta
// ---------------------------------------------------------------------------

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TFeatures extends TableFeatures, TData extends RowData, TValue extends CellData = CellData> {
    truncate?: boolean;
  }
}

// ---------------------------------------------------------------------------
// Table features
// ---------------------------------------------------------------------------

/** v8 sampled the rows from this index on to choose an automatic sort function. */
const AUTO_SORT_SAMPLE_OFFSET = 10;
const DIGIT_RUN = /\d+/;

type AutoSortFnName = "datetime" | "alphanumeric" | "text" | "basic";

interface LooseColumnDef {
  sortFn?: unknown;
  enableSorting?: boolean;
  accessorKey?: string | number;
  accessorFn?: (row: RowData, index: number) => unknown;
  columns?: readonly LooseColumnDef[];
}

function readAccessor(column: LooseColumnDef): ((row: RowData, index: number) => unknown) | undefined {
  if (column.accessorFn) return column.accessorFn;
  const key = column.accessorKey;
  if (key === undefined) return undefined;
  if (typeof key !== "string" || !key.includes(".")) return (row) => (row as Record<string | number, unknown>)[key];
  const path = key.split(".");
  return (row) => path.reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], row);
}

/** The automatic sort function TanStack Table v8 chose for a column. */
function v8AutoSortFn(accessor: (row: RowData, index: number) => unknown, rows: readonly RowData[]): AutoSortFnName {
  let sawString = false;
  for (let index = AUTO_SORT_SAMPLE_OFFSET; index < rows.length; index++) {
    const value = accessor(rows[index]!, index);
    if (Object.prototype.toString.call(value) === "[object Date]") return "datetime";
    if (typeof value === "string") {
      sawString = true;
      if (DIGIT_RUN.test(value)) return "alphanumeric";
    }
  }
  return sawString ? "text" : "basic";
}

/**
 * Gives each column that leaves its sort function to TanStack the function v8
 * would have chosen, so a table sorts in v1.3.0 as it did in v1.2.x.
 *
 * Both versions choose from sample rows, but not the same ones: v8 looked at
 * the rows after the first ten, v9 looks at the first ten. A table of ten rows
 * or fewer therefore always sorted with `basic` in v8, and a larger one can
 * differ too, for example ten decimal strings followed by empty rows. Decimal
 * strings sort numerically under `basic` and by digit group under
 * `alphanumeric` ("0.9" before "0.15"), so the difference is visible.
 *
 * The name of a built-in function is set, not a function, so a column still
 * counts as using a built-in sort.
 */
function withV8AutoSortFns<TColumn extends object>(columns: readonly TColumn[], rows: readonly RowData[]): TColumn[] {
  return columns.map((column) => {
    const def = column as LooseColumnDef;
    if (def.columns) return { ...column, columns: withV8AutoSortFns(def.columns, rows) };
    if (def.enableSorting === false || (def.sortFn !== undefined && def.sortFn !== "auto")) return column;
    const accessor = readAccessor(def);
    return accessor ? { ...column, sortFn: v8AutoSortFn(accessor, rows) } : column;
  });
}

/**
 * The TanStack Table features the DataTable registers. TanStack Table v9 only
 * exposes the APIs of registered features, so a column definition, cell or
 * `useDataTable().table` can use exactly these: column order, size and
 * visibility, and row pagination, selection and sorting. Every built-in sort
 * function is registered, so `sortFn` accepts each of their names.
 *
 * These are the features of the DataTable's public types, and of a table the
 * engine does not answer (see `engineSupports` in `data-table-engine.ts`). A
 * table on the engine registers the same features with the engine's source in
 * place of the two row models, and its instance answers the same APIs.
 *
 * Defined once at module scope: `useTable` needs a stable `features` object.
 */
const dataTableFeatures = tableFeatures({
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
});

/** The feature set of the DataTable's TanStack table: the first type argument of every TanStack type it hands out. */
type DataTableFeatures = typeof dataTableFeatures;

/** A DataTable column definition: TanStack's `ColumnDef` bound to the features the DataTable registers. */
type DataTableColumnDef<TData extends RowData, TValue extends CellData = unknown> = ColumnDef<
  DataTableFeatures,
  TData,
  TValue
>;

/** The TanStack table instance behind a DataTable, as `useDataTable().table` returns it. */
type DataTableInstance<TData extends RowData> = ReactTable<DataTableFeatures, TData>;

// ---------------------------------------------------------------------------
// Filter types
// ---------------------------------------------------------------------------

type FilterOperator = "contains" | "equals" | "not_equals" | "starts_with" | "ends_with" | "is_empty" | "is_not_empty";

interface FilterCondition {
  /** Stable unique key for React reconciliation. */
  id: string;
  columnId: string;
  operator: FilterOperator;
  value: string;
}

interface FilterColumnConfig {
  columnId: string;
  label?: string;
  operators?: FilterOperator[];
}

// ---------------------------------------------------------------------------
// Grouping types
// ---------------------------------------------------------------------------

interface GroupColumnConfig {
  columnId: string;
  label?: string;
}

export function applyFilterCondition(cellValue: string, operator: FilterOperator, filterValue: string): boolean {
  const cell = cellValue.toLowerCase().trim();
  const filter = filterValue.toLowerCase().trim();
  switch (operator) {
    case "contains":
      return cell.includes(filter);
    case "equals":
      return cell === filter;
    case "not_equals":
      return cell !== filter;
    case "starts_with":
      return cell.startsWith(filter);
    case "ends_with":
      return cell.endsWith(filter);
    case "is_empty":
      return cell === "";
    case "is_not_empty":
      return cell !== "";
    default: {
      const _exhaustive: never = operator;
      void _exhaustive;
      return true;
    }
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface TableContextValue<TData extends RowData> {
  table: DataTableInstance<TData>;
  columnLabels: Record<string, string>;
  setColumnLabel: (columnId: string, label: string) => void;
  filters: FilterCondition[];
  setFilters: (filters: FilterCondition[]) => void;
  filterConfig: FilterColumnConfig[];
  enableFiltering: boolean;
  grouping: string | null;
  setGrouping: (columnId: string | null) => void;
  groupConfig: GroupColumnConfig[];
  enableGrouping: boolean;
}

const TableContext = React.createContext<TableContextValue<RowData> | null>(null);

function useDataTable<TData extends RowData = RowData>() {
  const ctx = React.useContext(TableContext) as TableContextValue<TData> | null;
  if (!ctx) {
    throw new Error("useDataTable must be used within a <DataTable>");
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// DraggableHeader
// ---------------------------------------------------------------------------

function DraggableHeader<TData extends RowData>({
  header,
  children,
  position,
  numeric,
  truncate,
  ariaSort,
}: {
  header: Header<DataTableFeatures, TData, unknown>;
  children: React.ReactNode;
  position?: "first" | "last" | "middle";
  numeric?: boolean;
  truncate?: boolean;
  ariaSort?: React.AriaAttributes["aria-sort"];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: header.column.id,
  });

  const { columnLabels } = useDataTable();
  const columnLabel =
    columnLabels[header.column.id] ??
    (header.column.columnDef.meta as { label?: string } | undefined)?.label ??
    (typeof header.column.columnDef.header === "string" ? header.column.columnDef.header : header.column.id);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform ? { ...transform, scaleX: 1, scaleY: 1 } : null),
    transition,
    position: "relative",
  };

  return (
    <TableHead
      ref={setNodeRef}
      style={style}
      aria-sort={ariaSort}
      variant={numeric ? "numeric" : undefined}
      truncate={truncate}
      className={cn(
        "group/header transition-shadow duration-150",
        !isDragging && position === "first" && "hover:shadow-[inset_-1px_0_0_0_var(--color-border)]",
        !isDragging && position === "last" && "hover:shadow-[inset_1px_0_0_0_var(--color-border)]",
        !isDragging &&
          position === "middle" &&
          "hover:shadow-[inset_1px_0_0_0_var(--color-border),inset_-1px_0_0_0_var(--color-border)]",
        isDragging && "opacity-40",
      )}
    >
      <div className={cn("flex items-center gap-1 min-w-0", numeric && "flex-row-reverse")}>
        <div className="flex-1 min-w-0">{children}</div>
        <button
          type="button"
          data-drag-handle=""
          aria-label={`Drag to reorder ${columnLabel} column`}
          className="cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing opacity-0 group-hover/header:opacity-100 transition-opacity"
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-3.5" />
        </button>
      </div>
    </TableHead>
  );
}

// ---------------------------------------------------------------------------
// Shared header / body renderers (extracted to reduce cognitive complexity)
// ---------------------------------------------------------------------------

const SORT_BUTTON_SELECTOR = "[data-slot='data-table-sort']";
/** Controls a `header` template may render that have their own click action. */
const HEADER_CONTROL_SELECTOR = "a, button, input, select, textarea";

interface SortableHeaderContentProps {
  header: Header<DataTableFeatures, RowData, unknown>;
  enableSorting: boolean;
  numericColumns: Set<string>;
  columnLabels: Record<string, string>;
  truncate?: boolean;
}

function SortableHeaderContent({
  header,
  enableSorting,
  numericColumns,
  columnLabels,
  truncate,
}: SortableHeaderContentProps) {
  const labelId = React.useId();
  if (header.isPlaceholder) return null;
  const canSort = enableSorting && header.column.getCanSort();
  const sorted = header.column.getIsSorted();
  const isNumeric = numericColumns.has(header.column.id);

  const label = (
    <span id={canSort ? labelId : undefined} className={cn("min-w-0", truncate && "truncate")}>
      {columnLabels[header.column.id] ?? flexRender(header.column.columnDef.header, header.getContext())}
    </span>
  );

  if (!canSort) {
    return <div className={cn("flex items-center gap-1 min-w-0", isNumeric && "flex-row-reverse")}>{label}</div>;
  }

  const toggleSorting = header.column.getToggleSortingHandler();

  // The click handler is on the wrapper, so a click on the label sorts, and so
  // does a click on a tooltip trigger wrapped around it. Two kinds of click are
  // left alone: one on a control the `header` template rendered, which has its
  // own action, and one that only reaches here through React from a portal the
  // template opened (a menu or popover), which is not inside the header at all.
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (!event.currentTarget.contains(target)) return;
    const control = target.closest(HEADER_CONTROL_SELECTOR);
    if (control && event.currentTarget.contains(control) && !control.matches(SORT_BUTTON_SELECTOR)) return;
    toggleSorting?.(event);
  };

  // The button puts the header in the tab order, and Enter and Space on it
  // sort: a native button turns both into a click, which bubbles to the wrapper.
  // It holds only the icon and takes its name from the label beside it, because
  // a `header` template may render its own controls and a button must not
  // contain another interactive element. The sort state itself is announced by
  // `aria-sort` on the `<th>`. `role="presentation"` marks the wrapper as a
  // plain container that only catches the clicks of what is inside it.
  return (
    <div
      role="presentation"
      className={cn(
        "group/sort flex items-center gap-1 min-w-0 cursor-pointer select-none",
        isNumeric && "flex-row-reverse",
      )}
      onClick={handleClick}
    >
      {label}
      <button
        type="button"
        data-slot="data-table-sort"
        aria-labelledby={labelId}
        className={cn(
          "shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          !sorted && "opacity-0 group-hover/sort:opacity-100 focus-visible:opacity-100 transition-opacity",
        )}
      >
        {sorted === "asc" ? (
          <ArrowUpIcon className="size-3.5 text-foreground" />
        ) : sorted === "desc" ? (
          <ArrowDownIcon className="size-3.5 text-foreground" />
        ) : (
          <ArrowUpDownIcon className="size-3.5 text-muted-foreground" />
        )}
      </button>
    </div>
  );
}

/**
 * `aria-sort` for a column header: the direction on the sorted column, `none`
 * on the other sortable ones, and no attribute on a column that cannot sort.
 */
function getAriaSort(
  header: Header<DataTableFeatures, RowData, unknown>,
  enableSorting: boolean,
): React.AriaAttributes["aria-sort"] {
  if (header.isPlaceholder || !enableSorting || !header.column.getCanSort()) return undefined;
  const sorted = header.column.getIsSorted();
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return "none";
}

type RowOf<TData extends RowData> = Row<DataTableFeatures, TData>;

const EMPTY_GROUP_KEY = "—";

function bucketRowsByGroup<TData extends RowData>(rows: RowOf<TData>[], grouping: string) {
  const buckets = new Map<string, RowOf<TData>[]>();
  const rawByKey = new Map<string, unknown>();
  for (const row of rows) {
    const raw = row.getValue(grouping);
    const isEmpty = raw == null || raw === "";
    const key = isEmpty ? EMPTY_GROUP_KEY : String(raw);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(row);
    } else {
      buckets.set(key, [row]);
      rawByKey.set(key, isEmpty ? null : raw);
    }
  }

  const keys = [...buckets.keys()];
  const allNumeric = keys.every((k) => k === EMPTY_GROUP_KEY || typeof rawByKey.get(k) === "number");
  keys.sort((a, b) => {
    if (a === EMPTY_GROUP_KEY) return 1;
    if (b === EMPTY_GROUP_KEY) return -1;
    if (allNumeric) return (rawByKey.get(a) as number) - (rawByKey.get(b) as number);
    return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  });

  return { order: keys, buckets };
}

function resolveGroupLabel<TData extends RowData>(
  table: DataTableInstance<TData>,
  grouping: string,
  groupConfig: GroupColumnConfig[],
  columnLabels: Record<string, string>,
): string {
  const groupColumn = table.getColumn(grouping);
  return (
    groupConfig.find((g) => g.columnId === grouping)?.label ??
    columnLabels[grouping] ??
    (typeof groupColumn?.columnDef.header === "string" ? groupColumn.columnDef.header : grouping)
  );
}

interface DataRowProps<TData extends RowData> {
  row: RowOf<TData>;
  numericColumns: Set<string>;
  truncate?: boolean;
}

function DataRow<TData extends RowData>({ row, numericColumns, truncate }: DataRowProps<TData>) {
  return (
    <TableRow data-state={row.getIsSelected() ? "selected" : undefined}>
      {row.getVisibleCells().map((cell) => (
        <TableCell
          key={cell.id}
          variant={numericColumns.has(cell.column.id) ? "numeric" : undefined}
          truncate={truncate && (cell.column.columnDef.meta?.truncate ?? true)}
        >
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>
      ))}
    </TableRow>
  );
}

interface GroupHeaderRowProps {
  groupKey: string;
  groupLabel: string;
  isExpanded: boolean;
  colSpan: number;
  onToggle: () => void;
}

function GroupHeaderRow({ groupKey, groupLabel, isExpanded, colSpan, onToggle }: GroupHeaderRowProps) {
  return (
    <TableRow data-slot="data-table-group-header">
      <TableCell colSpan={colSpan} className="p-0 font-medium">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? "Collapse" : "Expand"} group ${groupKey}`}
          className="flex w-full items-center gap-2 text-left p-4 in-data-[density=compact]:py-2 in-data-[density=relaxed]:py-5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {isExpanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="text-xs uppercase tracking-wide text-muted-foreground">{groupLabel}</span>
          <span className="truncate">{groupKey}</span>
        </button>
      </TableCell>
    </TableRow>
  );
}

interface GroupedRowsProps<TData extends RowData> {
  table: DataTableInstance<TData>;
  numericColumns: Set<string>;
  truncate?: boolean;
  grouping: string;
  groupConfig: GroupColumnConfig[];
  columnLabels: Record<string, string>;
  collapsedGroups: Set<string>;
  onToggleGroup: (key: string) => void;
}

function GroupedRows<TData extends RowData>({
  table,
  numericColumns,
  truncate,
  grouping,
  groupConfig,
  columnLabels,
  collapsedGroups,
  onToggleGroup,
}: GroupedRowsProps<TData>) {
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const rows = table.getSortedRowModel().rows;
  if (rows.length === 0) {
    return (
      <TableRow>
        <TableCell colSpan={visibleColumnCount} className="h-24 text-center text-muted-foreground">
          No results.
        </TableCell>
      </TableRow>
    );
  }

  const { order, buckets } = bucketRowsByGroup(rows, grouping);
  const groupLabel = resolveGroupLabel(table, grouping, groupConfig, columnLabels);

  return (
    <>
      {order.map((key) => {
        const groupRows = buckets.get(key) ?? [];
        const isExpanded = !collapsedGroups.has(key);
        return (
          <React.Fragment key={`group-${key}`}>
            <GroupHeaderRow
              groupKey={key}
              groupLabel={groupLabel}
              isExpanded={isExpanded}
              colSpan={visibleColumnCount}
              onToggle={() => onToggleGroup(key)}
            />
            {isExpanded &&
              groupRows.map((row) => (
                <DataRow key={row.id} row={row} numericColumns={numericColumns} truncate={truncate} />
              ))}
          </React.Fragment>
        );
      })}
    </>
  );
}

function deriveNumericColumns(data: readonly RowData[], columns: readonly object[]): Set<string> {
  if (data.length === 0) return new Set<string>();
  const first = data[0] as Record<string, unknown>;
  const ids = new Set<string>();
  for (const col of columns) {
    const key = "accessorKey" in col ? String(col.accessorKey) : "";
    if (key && typeof first[key] === "number") ids.add(key);
  }
  return ids;
}

function deriveAccessorConfig(columns: readonly object[]): { columnId: string }[] {
  return columns
    .filter((col) => "accessorKey" in col)
    .map((col) => ({ columnId: String((col as { accessorKey: unknown }).accessorKey) }));
}

/**
 * A copy of `value` that keeps its identity while the content stays the same,
 * for plain JSON values such as filter rows. A memo keyed on it then holds
 * when the value is rebuilt with nothing changed.
 */
function useSameContent<T>(value: T): T {
  const content = JSON.stringify(value);
  return React.useMemo(() => JSON.parse(content) as T, [content]);
}

/** Stands in for `data` on the table that is not drawing. */
const NO_ROWS: never[] = [];

function applyClientFilters<TData extends RowData>(data: TData[], filters: FilterCondition[]): TData[] {
  const active = filters.filter(
    (f) =>
      f.columnId && f.operator && (f.value.trim() !== "" || f.operator === "is_empty" || f.operator === "is_not_empty"),
  );
  if (active.length === 0) return data;
  return data.filter((row) =>
    active.every((condition) => {
      const cellValue = String((row as Record<string, unknown>)[condition.columnId] ?? "");
      return applyFilterCondition(cellValue, condition.operator, condition.value);
    }),
  );
}

function useColumnReorder<TData extends RowData>(table: DataTableInstance<TData>, columnOrder: ColumnOrderState) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const [draggingColumnId, setDraggingColumnId] = React.useState<string | null>(null);

  const handleDragStart = React.useCallback((event: DragStartEvent) => {
    setDraggingColumnId(String(event.active.id));
  }, []);

  const handleDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      setDraggingColumnId(null);
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const currentOrder = columnOrder.length > 0 ? columnOrder : table.getAllLeafColumns().map((column) => column.id);
      const oldIdx = currentOrder.indexOf(String(active.id));
      const newIdx = currentOrder.indexOf(String(over.id));
      if (oldIdx === -1 || newIdx === -1) return;
      const newOrder = arrayMove(currentOrder, oldIdx, newIdx);
      table.setColumnOrder(newOrder);
    },
    [columnOrder, table],
  );

  const draggingHeader = draggingColumnId ? table.getFlatHeaders().find((h) => h.column.id === draggingColumnId) : null;

  return { sensors, draggingHeader, handleDragStart, handleDragEnd };
}

function useGroupingState(
  controlledGrouping: string | null | undefined,
  onGroupingChange: ((grouping: string | null) => void) | undefined,
) {
  const [internalGrouping, setInternalGrouping] = React.useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(() => new Set());

  const grouping = controlledGrouping === undefined ? internalGrouping : controlledGrouping;

  const handleGroupingChange = React.useCallback(
    (next: string | null) => {
      setCollapsedGroups(new Set());
      (onGroupingChange ?? setInternalGrouping)(next);
    },
    [onGroupingChange],
  );

  const toggleGroup = React.useCallback((key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return { grouping, collapsedGroups, handleGroupingChange, toggleGroup };
}

interface TableSurfaceProps<TData extends RowData> {
  table: DataTableInstance<TData>;
  columns: readonly object[];
  variant: React.ComponentProps<typeof Table>["variant"];
  containerClassName?: React.ComponentProps<typeof Table>["containerClassName"];
  density: "compact" | "default" | "relaxed";
  hasExplicitSize: boolean;
  enableSorting: boolean;
  enableColumnReorder: boolean;
  enableGrouping: boolean;
  grouping: string | null;
  groupConfig: GroupColumnConfig[];
  collapsedGroups: Set<string>;
  onToggleGroup: (key: string) => void;
  numericColumns: Set<string>;
  columnLabels: Record<string, string>;
  truncate: boolean;
  reorderSensors: ReturnType<typeof useSensors>;
  draggingHeader: ReturnType<DataTableInstance<TData>["getFlatHeaders"]>[number] | null | undefined;
  onDragStart: (event: DragStartEvent) => void;
  onDragEnd: (event: DragEndEvent) => void;
}

function HeaderCells<TData extends RowData>({
  table,
  enableSorting,
  numericColumns,
  columnLabels,
  truncate,
}: {
  table: DataTableInstance<TData>;
  enableSorting: boolean;
  numericColumns: Set<string>;
  columnLabels: Record<string, string>;
  truncate: boolean;
}) {
  return (
    <>
      {table.getHeaderGroups().map((headerGroup) => (
        <TableRow key={headerGroup.id}>
          {headerGroup.headers.map((header) => (
            <TableHead
              key={header.id}
              aria-sort={getAriaSort(header as Header<DataTableFeatures, RowData, unknown>, enableSorting)}
              variant={numericColumns.has(header.column.id) ? "numeric" : undefined}
              truncate={truncate && (header.column.columnDef.meta?.truncate ?? true)}
            >
              <SortableHeaderContent
                header={header as Header<DataTableFeatures, RowData, unknown>}
                enableSorting={enableSorting}
                numericColumns={numericColumns}
                columnLabels={columnLabels}
                truncate={truncate && (header.column.columnDef.meta?.truncate ?? true)}
              />
            </TableHead>
          ))}
        </TableRow>
      ))}
    </>
  );
}

function DraggableHeaderCells<TData extends RowData>({
  table,
  enableSorting,
  numericColumns,
  columnLabels,
  truncate,
}: {
  table: DataTableInstance<TData>;
  enableSorting: boolean;
  numericColumns: Set<string>;
  columnLabels: Record<string, string>;
  truncate: boolean;
}) {
  return (
    <>
      {table.getHeaderGroups().map((headerGroup) => (
        <TableRow key={headerGroup.id}>
          {headerGroup.headers.map((header, headerIdx) => {
            const position =
              headerIdx === 0 ? "first" : headerIdx === headerGroup.headers.length - 1 ? "last" : "middle";
            return (
              <DraggableHeader
                key={header.id}
                header={header}
                position={position}
                ariaSort={getAriaSort(header as Header<DataTableFeatures, RowData, unknown>, enableSorting)}
                numeric={numericColumns.has(header.column.id)}
                truncate={truncate && (header.column.columnDef.meta?.truncate ?? true)}
              >
                <SortableHeaderContent
                  header={header as Header<DataTableFeatures, RowData, unknown>}
                  enableSorting={enableSorting}
                  numericColumns={numericColumns}
                  columnLabels={columnLabels}
                  truncate={truncate && (header.column.columnDef.meta?.truncate ?? true)}
                />
              </DraggableHeader>
            );
          })}
        </TableRow>
      ))}
    </>
  );
}

function ColGroup<TData extends RowData>({
  table,
  useFlexSize,
}: {
  table: DataTableInstance<TData>;
  useFlexSize: boolean;
}) {
  return (
    <colgroup>
      {table
        .getHeaderGroups()[0]
        ?.headers.map((header) =>
          useFlexSize ? (
            <col key={header.id} style={{ width: header.column.getSize() }} />
          ) : (
            <col
              key={header.id}
              style={header.column.columnDef.size == null ? undefined : { width: header.column.columnDef.size }}
            />
          ),
        )}
    </colgroup>
  );
}

function TableSurface<TData extends RowData>(props: TableSurfaceProps<TData>) {
  const {
    table,
    columns,
    variant,
    containerClassName,
    density,
    hasExplicitSize,
    enableSorting,
    enableColumnReorder,
    enableGrouping,
    grouping,
    groupConfig,
    collapsedGroups,
    onToggleGroup,
    numericColumns,
    columnLabels,
    truncate,
    reorderSensors,
    draggingHeader,
    onDragStart,
    onDragEnd,
  } = props;

  const body = (
    <DataTableRows
      table={table}
      columns={columns}
      numericColumns={numericColumns}
      truncate={truncate}
      grouping={enableGrouping ? grouping : null}
      groupConfig={groupConfig}
      columnLabels={columnLabels}
      collapsedGroups={collapsedGroups}
      onToggleGroup={onToggleGroup}
    />
  );

  if (enableColumnReorder) {
    return (
      <DndContext
        sensors={reorderSensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToHorizontalAxis]}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={table.getFlatHeaders().map((h) => h.column.id)}
          strategy={horizontalListSortingStrategy}
        >
          <Table
            data-density={density}
            variant={variant}
            containerClassName={containerClassName}
            layout={hasExplicitSize ? "fixed" : undefined}
          >
            {hasExplicitSize && <ColGroup table={table} useFlexSize />}
            <TableHeader>
              <DraggableHeaderCells
                table={table}
                enableSorting={enableSorting}
                numericColumns={numericColumns}
                columnLabels={columnLabels}
                truncate={truncate}
              />
            </TableHeader>
            <TableBody>{body}</TableBody>
          </Table>
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {draggingHeader && (
            <div className="rounded-md border bg-background px-4 py-3 text-sm font-medium shadow-elevation-5">
              {columnLabels[draggingHeader.column.id] ??
                (typeof draggingHeader.column.columnDef.header === "string"
                  ? draggingHeader.column.columnDef.header
                  : draggingHeader.column.id)}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    );
  }

  return (
    <Table
      data-density={density}
      variant={variant}
      containerClassName={containerClassName}
      layout={hasExplicitSize ? "fixed" : undefined}
    >
      {hasExplicitSize && <ColGroup table={table} useFlexSize={false} />}
      <TableHeader>
        <HeaderCells
          table={table}
          enableSorting={enableSorting}
          numericColumns={numericColumns}
          columnLabels={columnLabels}
          truncate={truncate}
        />
      </TableHeader>
      <TableBody>{body}</TableBody>
    </Table>
  );
}

function DataTableRows<TData extends RowData>({
  table,
  columns,
  numericColumns,
  truncate,
  grouping,
  groupConfig,
  columnLabels,
  collapsedGroups,
  onToggleGroup,
}: {
  table: DataTableInstance<TData>;
  columns: readonly object[];
  numericColumns: Set<string>;
  truncate?: boolean;
  grouping: string | null;
  groupConfig: GroupColumnConfig[];
  columnLabels: Record<string, string>;
  collapsedGroups: Set<string>;
  onToggleGroup: (key: string) => void;
}) {
  if (grouping) {
    return (
      <GroupedRows
        table={table}
        numericColumns={numericColumns}
        truncate={truncate}
        grouping={grouping}
        groupConfig={groupConfig}
        columnLabels={columnLabels}
        collapsedGroups={collapsedGroups}
        onToggleGroup={onToggleGroup}
      />
    );
  }

  if (table.getRowModel().rows.length === 0) {
    return (
      <TableRow>
        <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
          No results.
        </TableCell>
      </TableRow>
    );
  }

  return table.getRowModel().rows.map((row) => (
    <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}>
      {row.getVisibleCells().map((cell) => (
        <TableCell
          key={cell.id}
          variant={numericColumns.has(cell.column.id) ? "numeric" : undefined}
          truncate={truncate && (cell.column.columnDef.meta?.truncate ?? true)}
        >
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>
      ))}
    </TableRow>
  ));
}

// ---------------------------------------------------------------------------
// Slot categorization
// ---------------------------------------------------------------------------

function categorizeSlots(children: React.ReactNode) {
  const toolbarSlots: React.ReactNode[] = [];
  const filterSlots: React.ReactNode[] = [];
  const groupSlots: React.ReactNode[] = [];
  const paginationSlots: React.ReactNode[] = [];
  const restSlots: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && isElementOfType(child, TableToolbar)) {
      toolbarSlots.push(child);
    } else if (React.isValidElement(child) && (child.type as React.ComponentType).displayName === "DataTableFilter") {
      filterSlots.push(child);
    } else if (React.isValidElement(child) && (child.type as React.ComponentType).displayName === "DataTableGroup") {
      groupSlots.push(child);
    } else if (React.isValidElement(child) && child.type === DataTablePagination) {
      paginationSlots.push(child);
    } else {
      restSlots.push(child);
    }
  });
  return { toolbarSlots, filterSlots, groupSlots, paginationSlots, restSlots };
}

// ---------------------------------------------------------------------------
// DataTable
// ---------------------------------------------------------------------------

interface DataTableProps<TData extends RowData, TValue extends CellData = unknown> {
  columns: DataTableColumnDef<TData, TValue>[];
  data: TData[];
  /**
   * Returns a stable id for a row, such as its database key. Without it a row
   * is identified by its index, so row selection stays on a position rather
   * than a record when `data` is reordered, filtered or refetched.
   *
   * Pass a stable function (a module constant or `useCallback`). An inline
   * function gives a new `useDataTable().table` object on every render.
   */
  getRowId?: (originalRow: TData, index: number) => string;
  /** @deprecated Use `<TableToolbar>` as a child instead */
  toolbar?: React.ReactNode;
  enableSorting?: boolean;
  enableColumnVisibility?: boolean;
  columnOrder?: ColumnOrderState;
  onColumnOrderChange?: (order: ColumnOrderState) => void;
  columnVisibility?: ColumnVisibilityState;
  onColumnVisibilityChange?: (vis: ColumnVisibilityState) => void;
  columnLabels?: Record<string, string>;
  onColumnLabelChange?: (columnId: string, label: string) => void;
  enablePagination?: boolean;
  defaultPageSize?: number;
  pagination?: PaginationState;
  onPaginationChange?: (pagination: PaginationState) => void;
  enableColumnReorder?: boolean;
  enableFiltering?: boolean;
  filters?: FilterCondition[];
  onFiltersChange?: (filters: FilterCondition[]) => void;
  filterConfig?: FilterColumnConfig[];
  /** When true, filtering is handled externally — onFiltersChange fires but rows are not filtered client-side. */
  manualFiltering?: boolean;
  enableGrouping?: boolean;
  /** ID of the column currently grouped by, or null for no grouping. */
  grouping?: string | null;
  onGroupingChange?: (grouping: string | null) => void;
  groupConfig?: GroupColumnConfig[];
  density?: "compact" | "default" | "relaxed";
  children?: React.ReactNode;
  className?: string;
  /** Variant passed to the base Table component */
  variant?: React.ComponentProps<typeof Table>["variant"];
  /** className passed to the base Table's container div */
  containerClassName?: React.ComponentProps<typeof Table>["containerClassName"];
  truncate?: boolean;
}

function DataTable<TData extends RowData, TValue extends CellData = unknown>({
  columns,
  data,
  getRowId,
  toolbar,
  enableSorting = false,
  enableColumnVisibility = false,
  children,
  columnOrder: controlledColumnOrder,
  onColumnOrderChange,
  columnVisibility: controlledColumnVisibility,
  onColumnVisibilityChange,
  columnLabels: controlledColumnLabels,
  onColumnLabelChange,
  enablePagination = false,
  defaultPageSize = 10,
  pagination: controlledPagination,
  onPaginationChange,
  enableColumnReorder = false,
  enableFiltering = false,
  filters: controlledFilters,
  onFiltersChange,
  filterConfig,
  manualFiltering = false,
  enableGrouping = false,
  grouping: controlledGrouping,
  onGroupingChange,
  groupConfig,
  density = "default",
  className,
  variant = "card",
  containerClassName,
  truncate = true,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [internalColumnVisibility, setInternalColumnVisibility] = React.useState<ColumnVisibilityState>({});
  const [internalColumnOrder, setInternalColumnOrder] = React.useState<ColumnOrderState>([]);
  const [internalColumnLabels, setInternalColumnLabels] = React.useState<Record<string, string>>({});
  const [internalPagination, setInternalPagination] = React.useState<PaginationState>({
    pageIndex: 0,
    pageSize: defaultPageSize,
  });
  const [internalFilters, setInternalFilters] = React.useState<FilterCondition[]>([]);
  const { grouping, collapsedGroups, handleGroupingChange, toggleGroup } = useGroupingState(
    controlledGrouping,
    onGroupingChange,
  );

  const pagination = controlledPagination ?? internalPagination;
  const filters = controlledFilters ?? internalFilters;

  const columnVisibility = controlledColumnVisibility ?? internalColumnVisibility;
  const columnOrder = controlledColumnOrder ?? internalColumnOrder;
  const columnLabels = controlledColumnLabels ?? internalColumnLabels;

  const handlePaginationChange = React.useMemo(() => {
    if (!enablePagination) return;
    if (onPaginationChange) {
      return (updater: PaginationState | ((prev: PaginationState) => PaginationState)) => {
        const next = typeof updater === "function" ? updater(controlledPagination!) : updater;
        onPaginationChange(next);
      };
    }
    return setInternalPagination;
  }, [enablePagination, onPaginationChange, controlledPagination]);

  const handleVisibilityChange = React.useMemo(() => {
    if (!enableColumnVisibility) return;
    return (updater: ColumnVisibilityState | ((prev: ColumnVisibilityState) => ColumnVisibilityState)) => {
      const next = typeof updater === "function" ? updater(columnVisibility) : updater;
      (onColumnVisibilityChange ?? setInternalColumnVisibility)(next);
    };
  }, [enableColumnVisibility, columnVisibility, onColumnVisibilityChange]);

  const handleFiltersChange = React.useCallback(
    (newFilters: FilterCondition[]) => {
      (onFiltersChange ?? setInternalFilters)(newFilters);
    },
    [onFiltersChange],
  );

  const resolvedFilterConfig: FilterColumnConfig[] = React.useMemo(
    () => filterConfig ?? deriveAccessorConfig(columns),
    [filterConfig, columns],
  );

  const resolvedGroupConfig: GroupColumnConfig[] = React.useMemo(
    () => groupConfig ?? deriveAccessorConfig(columns),
    [groupConfig, columns],
  );

  const handleColumnOrderChange = React.useCallback(
    (updater: ColumnOrderState | ((prev: ColumnOrderState) => ColumnOrderState)) => {
      const next = typeof updater === "function" ? updater(columnOrder) : updater;
      (onColumnOrderChange ?? setInternalColumnOrder)(next);
    },
    [columnOrder, onColumnOrderChange],
  );

  const filtersData = enableFiltering && !manualFiltering;

  // The engine takes a large sortable table (see `engineWants`). Every other
  // table stays on TanStack's own row models, which sort as v1.2.x did.
  const wantsEngine = enableSorting && engineWants(data, columns);

  // The engine answers the filter rows it reads as the kit does. Any other row
  // is applied to `data` first, so the engine holds only rows that pass it.
  const engineFilters = React.useMemo(
    () => (wantsEngine ? splitFilters(data, columns, filtersData ? filters : NO_ROWS) : NO_ENGINE_FILTERS),
    [wantsEngine, data, columns, filters, filtersData],
  );
  // Compared by content: `engineFilters` is rebuilt for a new `columns` array,
  // and a new `engineData` array for the same rows would send the table back
  // to its first page.
  const filtersBeforeEngine = useSameContent(engineFilters.rest);
  const enginePredicates = useSameContent(engineFilters.predicates);
  const engineData = React.useMemo((): TData[] => {
    if (!wantsEngine) return NO_ROWS;
    return filtersBeforeEngine.length > 0 ? applyClientFilters(data, filtersBeforeEngine) : data;
  }, [wantsEngine, data, filtersBeforeEngine]);

  // The engine draws a page as a window of rows over its sorted, filtered order.
  const rowWindow = React.useMemo(
    () =>
      enablePagination ? { start: pagination.pageIndex * pagination.pageSize, size: pagination.pageSize } : ALL_ROWS,
    [enablePagination, pagination.pageIndex, pagination.pageSize],
  );
  const engineState = React.useMemo(() => ({ rowWindow, enginePredicates }), [rowWindow, enginePredicates]);

  // A key that is switched off is passed as `undefined`, not left out: v9 then
  // resolves it to the table's initial state. A missing key would fall back to
  // the table's own copy of the last controlled value, so an order reset to
  // `[]`, or sorting switched off after a sort, would keep showing the old state.
  const tableState = React.useMemo(
    () => ({
      sorting: enableSorting ? sorting : undefined,
      columnVisibility: enableColumnVisibility ? columnVisibility : undefined,
      columnOrder: columnOrder.length > 0 ? columnOrder : undefined,
      ...(enablePagination ? { pagination } : {}),
      // Kept here rather than in either table, so ticked rows outlive a switch
      // between the two.
      rowSelection,
    }),
    [
      enableSorting,
      sorting,
      enableColumnVisibility,
      columnVisibility,
      columnOrder,
      enablePagination,
      pagination,
      rowSelection,
    ],
  );

  // What both tables share. Memoized because `useTable` returns a new `table`
  // object whenever the options object changes. With stable options, `table`
  // changes only with the data, the columns, `getRowId` or the table state.
  const sharedOptions = React.useMemo(
    () => ({
      getRowId,
      onSortingChange: enableSorting ? setSorting : undefined,
      onPaginationChange: handlePaginationChange,
      onColumnVisibilityChange: handleVisibilityChange,
      onColumnOrderChange: handleColumnOrderChange,
      onRowSelectionChange: setRowSelection,
      // Without pagination the table must not slice rows into its default page
      // of ten, and a new sort has no page to go back to.
      manualPagination: !enablePagination,
    }),
    [
      getRowId,
      enableSorting,
      handlePaginationChange,
      handleVisibilityChange,
      handleColumnOrderChange,
      enablePagination,
    ],
  );

  // v9 column definitions are invariant in their value type and the table
  // options take the `unknown` form, so the caller's `TValue` is widened here.
  const widenedColumns = columns as readonly DataTableColumnDef<TData>[];

  // TanStack v9 in manual mode: the engine sorts and filters, and select-all
  // reads the engine's matching rows. It takes the columns as the caller wrote
  // them, because it sorts by its own rules and refuses a text sort function.
  const engineOptions = React.useMemo(
    () => ({ ...sharedOptions, data: engineData, columns: widenedColumns }),
    [sharedOptions, engineData, widenedColumns],
  );
  const engineTable = useEngineTable<DataTableInstance<TData>>(engineOptions, tableState, engineState);

  // The engine refuses a few column set-ups, such as a sortable column of
  // arrays. Those tables stay on TanStack's own row models too.
  const onEngine = wantsEngine && engineSupports(engineTable);

  const tanstackData = React.useMemo((): TData[] => {
    if (onEngine) return NO_ROWS;
    return filtersData ? applyClientFilters(data, filters) : data;
  }, [onEngine, data, filters, filtersData]);

  // Skipped when sorting is off: the scan reads every row of every column.
  const tanstackColumns = React.useMemo(
    () => (enableSorting && !onEngine ? withV8AutoSortFns(widenedColumns, tanstackData) : widenedColumns),
    [widenedColumns, tanstackData, enableSorting, onEngine],
  );

  const tanstackOptions = React.useMemo(
    () => ({
      ...sharedOptions,
      features: dataTableFeatures,
      data: tanstackData,
      columns: tanstackColumns,
      state: tableState,
    }),
    [sharedOptions, tanstackData, tanstackColumns, tableState],
  );
  const tanstackTable = useTable(tanstackOptions);

  // Both tables answer the APIs of `DataTableFeatures`; the engine's has its
  // source's as well, which the public type leaves out.
  const table = onEngine ? engineTable : tanstackTable;

  const setColumnLabel = React.useCallback(
    (columnId: string, label: string) => {
      (onColumnLabelChange ?? ((id: string, l: string) => setInternalColumnLabels((prev) => ({ ...prev, [id]: l }))))(
        columnId,
        label,
      );
    },
    [onColumnLabelChange],
  );

  const {
    sensors: reorderSensors,
    draggingHeader,
    handleDragStart: handleColumnDragStart,
    handleDragEnd: handleColumnDragEnd,
  } = useColumnReorder(table, columnOrder);

  const numericColumns = React.useMemo(() => deriveNumericColumns(data, columns), [data, columns]);

  const hasExplicitSize = columns.some((c) => c.size != null);

  // Not memoized: `table` is a new object whenever the table state changes, and
  // children reading `table.state` need that fresh object.
  const ctx = {
    table,
    columnLabels,
    setColumnLabel,
    filters,
    setFilters: handleFiltersChange,
    filterConfig: resolvedFilterConfig,
    enableFiltering,
    grouping,
    setGrouping: handleGroupingChange,
    groupConfig: resolvedGroupConfig,
    enableGrouping,
  } as unknown as TableContextValue<RowData>;

  const { toolbarSlots, filterSlots, groupSlots, paginationSlots, restSlots } = categorizeSlots(children);

  return (
    <TableContext.Provider value={ctx}>
      <div data-slot="data-table" className={cn("w-full space-y-2", className)}>
        {toolbar}
        {toolbarSlots}
        {filterSlots}
        {groupSlots}
        <TableSurface
          table={table}
          columns={columns}
          variant={variant}
          containerClassName={containerClassName}
          density={density}
          hasExplicitSize={hasExplicitSize}
          enableSorting={enableSorting}
          enableColumnReorder={enableColumnReorder}
          enableGrouping={enableGrouping}
          grouping={grouping}
          groupConfig={resolvedGroupConfig}
          collapsedGroups={collapsedGroups}
          onToggleGroup={toggleGroup}
          numericColumns={numericColumns}
          columnLabels={columnLabels}
          truncate={truncate}
          reorderSensors={reorderSensors}
          draggingHeader={draggingHeader}
          onDragStart={handleColumnDragStart}
          onDragEnd={handleColumnDragEnd}
        />
        {paginationSlots}
        {restSlots}
      </div>
    </TableContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// TableToolbar
// ---------------------------------------------------------------------------

function TableToolbar({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="table-toolbar" className={cn("flex items-center justify-end gap-2", className)} {...props}>
      {children}
    </div>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TableToolbarWithRef = withRef("TableToolbar", TableToolbar);

export { DataTable, TableToolbarWithRef as TableToolbar, useDataTable };
export type {
  DataTableColumnDef,
  DataTableFeatures,
  DataTableInstance,
  DataTableProps,
  FilterCondition,
  FilterOperator,
  FilterColumnConfig,
  GroupColumnConfig,
};
