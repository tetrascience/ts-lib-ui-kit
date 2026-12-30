import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyFilterCondition, DataTable, useDataTable } from "./data-table";
import { engineConfig, splitFilters } from "./data-table-engine";
import { DataTablePagination } from "./data-table-pagination";

import type {
  DataTableColumnDef,
  DataTableInstance,
  DataTableProps,
  FilterCondition,
  FilterOperator,
} from "./data-table";

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

/** The row count a table has to pass to take the engine, as shipped. */
const SHIPPED_MIN_ROWS = engineConfig.minRows;

beforeEach(() => {
  // The seven-row sample runs on the engine in these tests. "DataTable and the
  // row threshold" below covers the shipped value.
  engineConfig.minRows = 0;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  engineConfig.minRows = SHIPPED_MIN_ROWS;
  flushSync(() => root.unmount());
  container.remove();
});

interface Sample {
  id: string;
  name: string;
  site: string | null;
  score: number | null;
  active: boolean;
}

const samples: Sample[] = [
  { id: "s1", name: "Sample 10", site: "Boston", score: 42, active: true },
  { id: "s2", name: "sample 2", site: "  boston  ", score: 7.5, active: false },
  { id: "s3", name: "Sample 1", site: null, score: null, active: true },
  { id: "s4", name: "Control (A+B)", site: "Cambridge", score: -3, active: false },
  { id: "s5", name: "control [x]", site: "", score: 100, active: true },
  { id: "s6", name: "Blank", site: "New Boston", score: 42, active: false },
  { id: "s7", name: "Élan", site: "Bost", score: 0, active: true },
];

const columns: DataTableColumnDef<Sample>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "site", header: "Site" },
  { accessorKey: "score", header: "Score" },
  { accessorKey: "active", header: "Active" },
];

const getRowId = (sample: Sample) => sample.id;

/** Hands the test the table instance, as an app reads it through `useDataTable`. */
let table: DataTableInstance<Sample>;
function Probe() {
  table = useDataTable<Sample>().table;
  return null;
}

function renderTable(props: Partial<DataTableProps<Sample>> = {}) {
  const { children, ...rest } = props;
  flushSync(() =>
    root.render(
      <DataTable columns={columns} data={samples} getRowId={getRowId} enableSorting {...rest}>
        <Probe />
        {children}
      </DataTable>,
    ),
  );
}

/** Runs a table update and flushes the page reset the engine schedules after a new sort or filter. */
async function act(update: () => void) {
  flushSync(update);
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync(() => {});
}

const shownIds = () => table.getRowModel().rows.map((row) => row.id);
const shownNames = () => [...container.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("td")?.textContent);
const idsOf = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

/** Whether the table drawing is the engine's: its instance carries the engine's source. */
const onEngine = () => "getSource" in table;

/** The predicates the engine is filtering by. */
const enginePredicates = () =>
  (table.store.state as unknown as { enginePredicates: readonly unknown[] }).enginePredicates;

const condition = (columnId: string, operator: FilterOperator, value = ""): FilterCondition => ({
  id: `${columnId}-${operator}-${value}`,
  columnId,
  operator,
  value,
});

/** The rows the kit's own filter rules pass: the answer the engine has to give. */
function expectedIds(filters: FilterCondition[], rows: Sample[] = samples) {
  return rows
    .filter((sample) =>
      filters.every((filter) =>
        applyFilterCondition(
          String((sample as unknown as Record<string, unknown>)[filter.columnId] ?? ""),
          filter.operator,
          filter.value,
        ),
      ),
    )
    .map((sample) => sample.id);
}

// ---------------------------------------------------------------------------
// The engine path
// ---------------------------------------------------------------------------

describe("DataTable on the engine", () => {
  it("runs the table in manual mode on the engine's source", () => {
    renderTable({ enableSorting: true });
    expect(onEngine()).toBe(true);
    expect(table.options.manualSorting).toBe(true);
    expect(shownIds()).toEqual(samples.map((sample) => sample.id));
  });

  it("draws and sorts where the User Timing API is missing, as in Jest's jsdom", async () => {
    const measure = Object.getOwnPropertyDescriptor(performance, "measure");
    Object.defineProperty(performance, "measure", { value: undefined, configurable: true, writable: true });
    try {
      renderTable({ enableSorting: true });
      await act(() => table.setSorting([{ id: "score", desc: true }]));
      expect(shownIds()[0]).toBe("s5");
    } finally {
      if (measure) Object.defineProperty(performance, "measure", measure);
      else Reflect.deleteProperty(performance, "measure");
    }
  });

  it("sorts numbers numerically with empty values last in both directions", async () => {
    renderTable({ enableSorting: true });
    await act(() => table.setSorting([{ id: "score", desc: false }]));
    expect(shownIds()).toEqual(["s4", "s7", "s2", "s1", "s6", "s5", "s3"]);
    await act(() => table.setSorting([{ id: "score", desc: true }]));
    expect(shownIds()).toEqual(["s5", "s1", "s6", "s2", "s7", "s4", "s3"]);
  });

  it("sorts text in natural order, ignoring case", async () => {
    renderTable({ enableSorting: true });
    await act(() => table.setSorting([{ id: "name", desc: false }]));
    const names = shownNames();
    expect(names.indexOf("Sample 1")).toBeLessThan(names.indexOf("sample 2"));
    expect(names.indexOf("sample 2")).toBeLessThan(names.indexOf("Sample 10"));
    expect(names.indexOf("Blank")).toBeLessThan(names.indexOf("Control (A+B)"));
  });

  it("breaks ties with the second sort", async () => {
    renderTable({ enableSorting: true });
    await act(() =>
      table.setSorting([
        { id: "score", desc: true },
        { id: "name", desc: false },
      ]),
    );
    expect(shownIds().slice(1, 3)).toEqual(["s6", "s1"]);
  });
});

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

describe("DataTable filters on the engine", () => {
  const operators: FilterOperator[] = [
    "contains",
    "equals",
    "not_equals",
    "starts_with",
    "ends_with",
    "is_empty",
    "is_not_empty",
  ];
  const values: Record<string, string[]> = {
    name: ["sample", "SAMPLE 1", " sample 2 ", "(a+b)", "[x]", "control", "zzz"],
    site: ["boston", "Bost", " BOSTON ", "new", "cambridge", "on"],
    score: ["42", "7.5", "-3", "0", "4", "100"],
    active: ["true", "false", "TRUE", "e"],
  };

  // The engine answers a filter on ASCII text alone, so "Élan" is left out here.
  // "filters text outside ASCII before the engine" below covers such a column.
  const asciiSamples = samples.filter((sample) => sample.id !== "s7");

  for (const [columnId, columnValues] of Object.entries(values)) {
    for (const operator of operators) {
      it(`answers ${operator} on ${columnId} as the kit's filter rules do`, () => {
        for (const value of operator.startsWith("is_") ? [""] : columnValues) {
          const filters = [condition(columnId, operator, value)];
          renderTable({ data: asciiSamples, enableFiltering: true, filters });
          expect(onEngine()).toBe(true);
          expect(enginePredicates()).toHaveLength(1);
          expect(shownIds(), `${operator} "${value}"`).toEqual(expectedIds(filters, asciiSamples));
        }
      });
    }
  }

  it("combines several filter rows, two of them on one column", () => {
    const filters = [
      condition("site", "contains", "bost"),
      condition("site", "not_equals", "boston"),
      condition("active", "equals", "true"),
    ];
    renderTable({ enableFiltering: true, filters });
    expect(enginePredicates()).toHaveLength(3);
    expect(shownIds()).toEqual(expectedIds(filters));
    expect(shownIds()).toEqual(["s7"]);
  });

  it("ignores a filter row with no value", () => {
    renderTable({ enableFiltering: true, filters: [condition("name", "contains", "  ")] });
    expect(enginePredicates()).toHaveLength(0);
    expect(shownIds()).toHaveLength(samples.length);
  });

  it("does not filter when manualFiltering is set", () => {
    renderTable({ enableFiltering: true, manualFiltering: true, filters: [condition("name", "contains", "sample")] });
    expect(enginePredicates()).toHaveLength(0);
    expect(shownIds()).toHaveLength(samples.length);
  });

  it("filters a column of mixed types before the engine, by the same rules", () => {
    interface Reading {
      id: string;
      value: number | string;
      taken: Date;
    }
    const readings: Reading[] = [
      { id: "r1", value: 12, taken: new Date("2026-01-02T00:00:00Z") },
      { id: "r2", value: "N/A", taken: new Date("2026-02-03T00:00:00Z") },
      { id: "r3", value: 120, taken: new Date("2026-01-04T00:00:00Z") },
    ];
    const readingColumns: DataTableColumnDef<Reading>[] = [{ accessorKey: "value" }, { accessorKey: "taken" }];
    const mixed = [{ id: "f1", columnId: "value", operator: "contains" as const, value: "12" }];
    expect(splitFilters(readings, readingColumns, mixed)).toEqual({ predicates: [], rest: mixed });
    const dates = [{ id: "f2", columnId: "taken", operator: "contains" as const, value: "Jan" }];
    expect(splitFilters(readings, readingColumns, dates).rest).toEqual(dates);

    let readingTable: DataTableInstance<Reading> | undefined;
    function ReadingProbe() {
      readingTable = useDataTable<Reading>().table;
      return null;
    }
    flushSync(() =>
      root.render(
        <DataTable columns={readingColumns} data={readings} enableFiltering filters={mixed}>
          <ReadingProbe />
        </DataTable>,
      ),
    );
    expect(readingTable!.getRowModel().rows.map((row) => row.original.id)).toEqual(["r1", "r3"]);
  });

  it("filters text outside ASCII before the engine, where lower-casing and a regex's case folding differ", () => {
    interface City {
      id: string;
      city: string;
    }
    const cities: City[] = [
      { id: "c1", city: "İstanbul" },
      { id: "c2", city: "ς" },
      { id: "c3", city: "Izmir" },
    ];
    const cityColumns: DataTableColumnDef<City>[] = [{ accessorKey: "city" }];
    const renderCities = (filters: FilterCondition[]) =>
      flushSync(() =>
        root.render(
          <DataTable
            columns={cityColumns}
            data={cities}
            getRowId={(city) => city.id}
            enableSorting
            enableFiltering
            filters={filters}
          >
            <Probe />
          </DataTable>,
        ),
      );
    const kitRows = (filter: FilterCondition) =>
      cities.filter((city) => applyFilterCondition(city.city, filter.operator, filter.value)).map((city) => city.id);

    const dotted = condition("city", "contains", "i");
    renderCities([dotted]);
    expect(onEngine()).toBe(true);
    expect(enginePredicates()).toHaveLength(0);
    expect(shownIds()).toEqual(kitRows(dotted));
    expect(shownIds()).toContain("c1");

    const sigma = condition("city", "equals", "σ");
    renderCities([sigma]);
    expect(enginePredicates()).toHaveLength(0);
    expect(shownIds()).toEqual(kitRows(sigma));
    expect(shownIds()).toEqual([]);
  });

  it("sends a value outside ASCII on an ASCII column before the engine too", () => {
    const filters = [condition("site", "equals", "ς")];
    renderTable({ enableFiltering: true, filters });
    expect(enginePredicates()).toHaveLength(0);
    expect(shownIds()).toEqual(expectedIds(filters));
  });

  it("filters on a key no column stores before the engine", () => {
    const filters = [condition("id", "equals", "s4")];
    expect(splitFilters(samples, columns, filters).rest).toEqual(filters);
    renderTable({ enableFiltering: true, filters });
    expect(shownIds()).toEqual(["s4"]);
  });
});

// ---------------------------------------------------------------------------
// Select-all
// ---------------------------------------------------------------------------

describe("DataTable select-all on the engine", () => {
  const filters = [condition("site", "contains", "bost")];
  const matching = ["s1", "s2", "s6", "s7"];

  it("selects every row the filter shows, on every page, and no other", async () => {
    renderTable({ enableFiltering: true, filters, enablePagination: true, defaultPageSize: 2 });
    expect(shownIds()).toEqual(["s1", "s2"]);

    await act(() => table.toggleAllRowsSelected(true));
    expect(Object.keys(table.store.state.rowSelection)).toEqual(matching);
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(matching);
    expect(idsOf(table.getFilteredSelectedRowModel().rows)).toEqual(matching);
    expect(table.getIsAllRowsSelected()).toBe(true);
    expect(container.querySelectorAll("tbody tr[data-state='selected']")).toHaveLength(2);
  });

  it("keeps the selection to those rows once the filter is cleared", async () => {
    renderTable({ enableFiltering: true, filters });
    await act(() => table.toggleAllRowsSelected(true));

    renderTable({ enableFiltering: true, filters: [] });
    expect(shownIds()).toHaveLength(samples.length);
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(matching);
    expect(table.getIsAllRowsSelected()).toBe(false);
    expect(table.getIsSomeRowsSelected()).toBe(true);
  });

  it("clears only the rows the filter shows", async () => {
    renderTable({ enableFiltering: true, filters: [] });
    await act(() => table.toggleAllRowsSelected(true));
    expect(idsOf(table.getSelectedRowModel().rows)).toHaveLength(samples.length);

    renderTable({ enableFiltering: true, filters });
    await act(() => table.toggleAllRowsSelected(false));
    expect(Object.keys(table.store.state.rowSelection)).toEqual(["s3", "s4", "s5"]);
  });

  it("leaves a ticked row the filter hides out of the selected row models", async () => {
    renderTable({ enableFiltering: true, filters: [] });
    await act(() => table.setRowSelection({ s1: true, s3: true }));
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(["s1", "s3"]);

    // s3 has no site, so the filter hides it: a bulk action must not reach it.
    renderTable({ enableFiltering: true, filters });
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(["s1"]);
    expect(idsOf(table.getFilteredSelectedRowModel().rows)).toEqual(["s1"]);
    expect(idsOf(table.getGroupedSelectedRowModel().rows)).toEqual(["s1"]);
    expect(Object.keys(table.store.state.rowSelection)).toEqual(["s1", "s3"]);
  });

  it("answers an empty selection without building a row for every matching row", async () => {
    let built = 0;
    const counted: DataTableColumnDef<Sample>[] = [
      {
        id: "name",
        accessorFn: (sample) => sample.name,
        // A full row model calls this once per row it builds.
        cell: ({ row }) => row.original.name,
      },
    ];
    const getCountedRowId = (sample: Sample) => {
      built += 1;
      return sample.id;
    };
    renderTable({ columns: counted, getRowId: getCountedRowId, enablePagination: true, defaultPageSize: 2 });
    expect(onEngine()).toBe(true);
    const afterDraw = built;

    const empty = table.getSelectedRowModel();
    expect(empty.rows).toEqual([]);
    expect(table.getFilteredSelectedRowModel()).toBe(empty);
    expect(table.getGroupedSelectedRowModel().rows).toEqual([]);
    expect(built).toBe(afterDraw);

    // A row unticked again leaves a `false` entry behind, which is still nothing selected.
    await act(() => table.setRowSelection({ s1: false }));
    expect(table.getSelectedRowModel()).toBe(empty);
  });

  it("keeps each selected row model until the selection or the rows change", async () => {
    renderTable({ enableFiltering: true, filters });
    await act(() => table.setRowSelection({ s1: true }));
    const models = () => [
      table.getSelectedRowModel(),
      table.getFilteredSelectedRowModel(),
      table.getGroupedSelectedRowModel(),
    ];
    const before = models();
    // A render that changes nothing the models read, as a parent's own state does.
    renderTable({ enableFiltering: true, filters, className: "other" });
    models().forEach((model, index) => {
      expect(model).toBe(before[index]);
      expect(model.rows).toBe(before[index]!.rows);
    });

    await act(() => table.setRowSelection({ s1: true, s2: true }));
    expect(table.getSelectedRowModel()).not.toBe(before[0]);
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(["s1", "s2"]);
  });

  it("returns the selected rows in the sorted order through the grouped model", async () => {
    renderTable({ enableSorting: true, enableFiltering: true, filters });
    await act(() => table.setSorting([{ id: "score", desc: true }]));
    await act(() => table.toggleAllRowsSelected(true));
    expect(idsOf(table.getGroupedSelectedRowModel().rows)).toEqual(shownIds());
  });

  // UXT-366: a header box that ticks only the page, then offers every row the filter shows.
  it("ticks only the page, then every row that matches the filter (UXT-366)", async () => {
    renderTable({ enableFiltering: true, filters, enablePagination: true, defaultPageSize: 2 });

    await act(() => table.toggleAllPageRowsSelected(true));
    expect(Object.keys(table.store.state.rowSelection)).toEqual(["s1", "s2"]);
    expect(table.getIsAllPageRowsSelected()).toBe(true);
    expect(table.getIsAllRowsSelected()).toBe(false);
    // The count the bar offers: "Select all 4 that match the filter".
    expect(table.getFilteredRowModel().rows).toHaveLength(matching.length);
    expect(table.getRowCount()).toBe(matching.length);

    await act(() => table.toggleAllRowsSelected(true));
    expect(table.getIsAllRowsSelected()).toBe(true);
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(matching);
  });
});

// ---------------------------------------------------------------------------
// Sort taken from the app
// ---------------------------------------------------------------------------

describe("DataTable sort set from outside the header (UXT-374)", () => {
  it("draws a sort an app sets through the table instance, with the header to match", async () => {
    renderTable({ enableSorting: true });
    await act(() => table.setSorting([{ id: "score", desc: true }]));
    expect(shownIds()[0]).toBe("s5");
    const headers = [...container.querySelectorAll("thead th")];
    expect(headers.map((th) => th.getAttribute("aria-sort"))).toEqual(["none", "none", "descending", "none"]);
    expect(table.store.state.sorting).toEqual([{ id: "score", desc: true }]);
  });

  it("reports a header click through the same state, and re-sorts on a new value", async () => {
    renderTable({ enableSorting: true });
    const sortButton = container.querySelectorAll<HTMLButtonElement>("[data-slot='data-table-sort']")[2];
    await act(() => sortButton.click());
    expect(table.store.state.sorting).toEqual([{ id: "score", desc: true }]);
    await act(() => table.setSorting([{ id: "name", desc: true }]));
    expect(shownNames()[0]).toBe("Sample 10");
  });
});

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

describe("DataTable pagination on the engine", () => {
  it("builds rows for the page alone and counts pages from the engine's matches", () => {
    renderTable({ enablePagination: true, defaultPageSize: 3, children: <DataTablePagination /> });
    expect(shownIds()).toEqual(["s1", "s2", "s3"]);
    expect(table.getRowCount()).toBe(7);
    expect(table.getPageCount()).toBe(3);
    expect(table.getPageOptions()).toEqual([0, 1, 2]);
    expect(table.getCanNextPage()).toBe(true);
    expect(table.getCanLastPage()).toBe(true);
    expect(container.querySelector("[data-slot='data-table-pagination']")).not.toBeNull();
  });

  it("moves to the last page and stops there", async () => {
    renderTable({ enablePagination: true, defaultPageSize: 3 });
    await act(() => table.lastPage());
    expect(shownIds()).toEqual(["s7"]);
    expect(table.getCanNextPage()).toBe(false);
    expect(table.getCanLastPage()).toBe(false);
  });

  it("counts pages over the filtered rows", () => {
    renderTable({
      enablePagination: true,
      defaultPageSize: 3,
      enableFiltering: true,
      filters: [condition("site", "contains", "bost")],
    });
    expect(table.getRowCount()).toBe(4);
    expect(table.getPageCount()).toBe(2);
  });

  it("goes back to the first page on a new sort", async () => {
    renderTable({ enableSorting: true, enablePagination: true, defaultPageSize: 3 });
    await act(() => table.setPageIndex(2));
    expect(shownIds()).toEqual(["s7"]);
    await act(() => table.setSorting([{ id: "score", desc: false }]));
    expect(table.store.state.pagination.pageIndex).toBe(0);
    expect(shownIds()).toEqual(["s4", "s7", "s2"]);
  });

  it("goes back to the first page on a new filter", async () => {
    renderTable({ enablePagination: true, defaultPageSize: 3, enableFiltering: true, filters: [] });
    await act(() => table.setPageIndex(1));
    await act(() =>
      renderTable({
        enablePagination: true,
        defaultPageSize: 3,
        enableFiltering: true,
        filters: [condition("site", "contains", "bost")],
      }),
    );
    expect(table.store.state.pagination.pageIndex).toBe(0);
    expect(shownIds()).toEqual(["s1", "s2", "s6"]);
  });

  it("stays on the page when only the column definitions are new", async () => {
    renderTable({ enablePagination: true, defaultPageSize: 3 });
    await act(() => table.setPageIndex(1));
    await act(() => renderTable({ enablePagination: true, defaultPageSize: 3, columns: [...columns] }));
    expect(table.store.state.pagination.pageIndex).toBe(1);
  });

  it("stays on the page for new column definitions under a filter applied before the engine", async () => {
    // A column of dates is filtered before the engine, so the engine's data is a filtered copy.
    interface Dated extends Sample {
      taken: Date;
    }
    const dated: Dated[] = samples.map((sample, index) => ({ ...sample, taken: new Date(2026, index % 2, 1) }));
    const datedColumns = (): DataTableColumnDef<Dated>[] => [{ accessorKey: "name" }, { accessorKey: "taken" }];
    let page = { pageIndex: 0, pageSize: 2 };
    const render = () =>
      flushSync(() =>
        root.render(
          <DataTable
            // New column definitions on every render, as an app that builds them in its render body passes.
            columns={datedColumns()}
            data={dated}
            getRowId={getRowId}
            enableSorting
            enableFiltering
            filters={[condition("taken", "contains", "jan")]}
            enablePagination
            pagination={page}
            onPaginationChange={(next) => {
              page = next;
            }}
          >
            <Probe />
          </DataTable>,
        ),
      );
    render();
    expect(onEngine()).toBe(true);
    expect(enginePredicates()).toHaveLength(0);
    await act(() => table.nextPage());
    expect(page.pageIndex).toBe(1);
    await act(render);
    await act(render);
    expect(page.pageIndex).toBe(1);
    expect(shownIds()).toEqual(["s5", "s7"]);
  });
});

// ---------------------------------------------------------------------------
// Row models
// ---------------------------------------------------------------------------

describe("DataTable row models on the engine", () => {
  it("keeps every matching row in the models before the page", async () => {
    renderTable({
      enableSorting: true,
      enablePagination: true,
      defaultPageSize: 2,
      enableFiltering: true,
      filters: [condition("site", "contains", "bost")],
    });
    await act(() => table.setSorting([{ id: "score", desc: true }]));

    expect(shownIds()).toEqual(["s1", "s6"]);
    expect(idsOf(table.getPaginatedRowModel().rows)).toEqual(["s1", "s6"]);
    expect(idsOf(table.getSortedRowModel().rows)).toEqual(["s1", "s6", "s2", "s7"]);
    expect(idsOf(table.getPrePaginatedRowModel().rows)).toEqual(["s1", "s6", "s2", "s7"]);
    expect(idsOf(table.getCoreRowModel().rows)).toEqual(["s1", "s2", "s6", "s7"]);
    expect(idsOf(table.getFilteredRowModel().rows)).toEqual(["s1", "s2", "s6", "s7"]);
    expect(idsOf(table.getPreSortedRowModel().rows)).toEqual(["s1", "s2", "s6", "s7"]);
    expect(table.getSortedRowModel().rowsById.s7.original.name).toBe("Élan");
    expect(table.getSortedRowModel()).toBe(table.getSortedRowModel());
  });

  it("hands a row's cells and selection state to a full model's rows", async () => {
    renderTable();
    await act(() => table.setRowSelection({ s3: true }));
    const row = table.getSortedRowModel().rows[2];
    expect(row.getValue("name")).toBe("Sample 1");
    expect(row.getIsSelected()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Tables the engine refuses
// ---------------------------------------------------------------------------

describe("DataTable off the engine", () => {
  it("sorts with a column's own sort function on TanStack's row models", async () => {
    const byLength: DataTableColumnDef<Sample>[] = [
      { accessorKey: "name", header: "Name", sortFn: (a, b) => a.original.name.length - b.original.name.length },
      { accessorKey: "score", header: "Score" },
    ];
    renderTable({ columns: byLength, enableSorting: true });
    expect(onEngine()).toBe(false);
    await act(() => table.setSorting([{ id: "name", desc: false }]));
    expect(shownNames()[0]).toBe("Élan");
    expect(shownNames().at(-1)).toBe("Control (A+B)");
  });

  it.each([
    ["a text sort function on text", { accessorKey: "name", sortFn: "text" }],
    ["an inverted sort", { accessorKey: "score", invertSorting: true }],
    ["empty values sorted first", { accessorKey: "score", sortUndefined: "first" }],
    ["a sortable column of arrays", { id: "tags", accessorFn: (sample: Sample) => [sample.name] }],
  ] as [string, DataTableColumnDef<Sample>][])("keeps a table with %s on TanStack's row models", (_name, column) => {
    renderTable({ columns: [column, { accessorKey: "active" }], enableSorting: true });
    expect(onEngine()).toBe(false);
    expect(shownIds()).toHaveLength(samples.length);
  });

  it("keeps a column of arrays on the engine once it cannot sort", () => {
    const tags: DataTableColumnDef<Sample> = {
      id: "tags",
      accessorFn: (sample) => [sample.name],
      enableSorting: false,
      cell: ({ row }) => row.original.name,
    };
    renderTable({ columns: [tags, { accessorKey: "score" }], enableSorting: true });
    expect(onEngine()).toBe(true);
    expect(shownNames()).toHaveLength(samples.length);
  });

  it("filters and pages as before", async () => {
    const custom: DataTableColumnDef<Sample>[] = [
      { accessorKey: "name", sortFn: (a, b) => a.original.name.localeCompare(b.original.name) },
      { accessorKey: "site" },
    ];
    const filters = [condition("site", "contains", "bost")];
    renderTable({ columns: custom, enableFiltering: true, filters, enablePagination: true, defaultPageSize: 3 });
    expect(onEngine()).toBe(false);
    expect(shownIds()).toEqual(["s1", "s2", "s6"]);
    expect(table.getPageCount()).toBe(2);
    await act(() => table.toggleAllRowsSelected(true));
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(expectedIds(filters));
  });

  it("keeps the ticked rows when new columns take the table off the engine", async () => {
    renderTable({ enableSorting: true });
    await act(() => table.setRowSelection({ s2: true, s5: true }));
    expect(onEngine()).toBe(true);

    const custom: DataTableColumnDef<Sample>[] = [
      { accessorKey: "name", sortFn: (a, b) => a.original.name.localeCompare(b.original.name) },
    ];
    renderTable({ columns: custom, enableSorting: true });
    expect(onEngine()).toBe(false);
    expect(idsOf(table.getSelectedRowModel().rows)).toEqual(["s2", "s5"]);
    expect(container.querySelectorAll("tbody tr[data-state='selected']")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Sort state the engine cannot answer
// ---------------------------------------------------------------------------

describe("DataTable sort entries on a column the engine does not store", () => {
  const actions: DataTableColumnDef<Sample> = { id: "actions", header: "Actions", cell: () => "Open" };

  it("ignores a sort set on a display column, as TanStack's sorted row model does", async () => {
    renderTable({ columns: [...columns, actions] });
    expect(onEngine()).toBe(true);
    await act(() => table.setSorting([{ id: "actions", desc: false }]));
    expect(shownIds()).toEqual(idsOf(samples));

    await act(() =>
      table.setSorting([
        { id: "actions", desc: false },
        { id: "score", desc: true },
      ]),
    );
    expect(shownIds()[0]).toBe("s5");
  });

  it("ignores a sort on a column that cannot sort", async () => {
    const tags: DataTableColumnDef<Sample> = {
      id: "tags",
      accessorFn: (sample) => [sample.name],
      enableSorting: false,
    };
    renderTable({ columns: [tags, { accessorKey: "score" }] });
    expect(onEngine()).toBe(true);
    await act(() => table.setSorting([{ id: "tags", desc: true }]));
    expect(shownIds()).toEqual(idsOf(samples));
  });

  it("keeps drawing when new columns leave the sorted column out", async () => {
    renderTable();
    await act(() => table.setSorting([{ id: "score", desc: true }]));
    expect(shownIds()[0]).toBe("s5");

    await act(() => renderTable({ columns: [{ accessorKey: "name", header: "Name" }] }));
    expect(onEngine()).toBe(true);
    expect(shownIds()).toEqual(idsOf(samples));
  });
});

// ---------------------------------------------------------------------------
// Which tables take the engine
// ---------------------------------------------------------------------------

describe("DataTable and the row threshold", () => {
  const rowsOf = (count: number): Sample[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `r${index}`,
      name: `Sample ${index}`,
      site: null,
      score: count - index,
      active: index % 2 === 0,
    }));

  beforeEach(() => {
    engineConfig.minRows = SHIPPED_MIN_ROWS;
  });

  it("keeps a table at the threshold on TanStack's row models, with the sort order of v1.2.x", async () => {
    renderTable({ data: samples });
    expect(onEngine()).toBe(false);
    // TanStack's `basic` reads a null score as 0. The engine would sort it last.
    await act(() => table.setSorting([{ id: "score", desc: false }]));
    expect(shownIds().indexOf("s3")).toBeLessThan(shownIds().indexOf("s2"));

    renderTable({ data: rowsOf(SHIPPED_MIN_ROWS), enablePagination: true });
    expect(onEngine()).toBe(false);
  });

  it("puts a sortable table above the threshold on the engine", async () => {
    renderTable({ data: rowsOf(SHIPPED_MIN_ROWS + 1), enablePagination: true });
    expect(onEngine()).toBe(true);
    await act(() => table.setSorting([{ id: "score", desc: false }]));
    expect(shownIds()[0]).toBe(`r${SHIPPED_MIN_ROWS}`);
    expect(table.getRowCount()).toBe(SHIPPED_MIN_ROWS + 1);
  });

  it("keeps a table that cannot sort off the engine, whatever its size", () => {
    renderTable({ data: rowsOf(SHIPPED_MIN_ROWS + 1), enableSorting: false, enablePagination: true });
    expect(onEngine()).toBe(false);
    expect(table.getRowCount()).toBe(SHIPPED_MIN_ROWS + 1);
  });
});

describe("DataTable number columns the engine would store as text", () => {
  interface Reading {
    id: string;
    value: number | string;
  }
  const readingColumns: DataTableColumnDef<Reading>[] = [{ accessorKey: "value" }];
  const renderReadings = (values: (number | string)[]) => {
    const readings = values.map((value, index) => ({ id: `v${index}`, value }));
    flushSync(() =>
      root.render(
        <DataTable columns={readingColumns} data={readings} getRowId={(reading) => reading.id} enableSorting>
          <Probe />
        </DataTable>,
      ),
    );
  };
  const shownValues = () => shownNames().map(Number);

  it("keeps a number column with stray text on TanStack's row models", () => {
    renderReadings([0.9, 0.15, 2.5, "N/A"]);
    expect(onEngine()).toBe(false);
  });

  it("sorts a number column that holds Infinity as numbers", async () => {
    renderReadings([-3, -10, 0.5, 4, Infinity]);
    expect(onEngine()).toBe(false);
    await act(() => table.setSorting([{ id: "value", desc: false }]));
    expect(shownValues()).toEqual([-10, -3, 0.5, 4, Infinity]);
  });

  it("keeps a column of finite numbers on the engine", async () => {
    renderReadings([0.9, 0.15, 2.5, -3]);
    expect(onEngine()).toBe(true);
    await act(() => table.setSorting([{ id: "value", desc: false }]));
    expect(shownValues()).toEqual([-3, 0.15, 0.9, 2.5]);
  });
});

describe("DataTable renders that change nothing", () => {
  it("reads a table the engine refuses at build once, not on every render", () => {
    let reads = 0;
    const tags: DataTableColumnDef<Sample> = {
      id: "tags",
      accessorFn: (sample) => {
        reads += 1;
        return [sample.name];
      },
      cell: ({ row }) => row.original.name,
    };
    const refused = [tags];
    renderTable({ columns: refused });
    expect(onEngine()).toBe(false);
    const afterMount = reads;
    expect(afterMount).toBeGreaterThan(0);

    renderTable({ columns: refused, className: "second" });
    renderTable({ columns: refused, className: "third" });
    expect(reads).toBe(afterMount);
  });

  it("keeps the same table object on the engine", () => {
    renderTable({ enablePagination: true });
    expect(onEngine()).toBe(true);
    const first = table;
    renderTable({ enablePagination: true, className: "second" });
    renderTable({ enablePagination: true, className: "third" });
    expect(table).toBe(first);
  });
});
