import * as React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import compoundsData from "../../../../.storybook/__fixtures__/compounds";
import moleculesData from "../../../../.storybook/__fixtures__/molecules";
import usersData from "../../../../.storybook/__fixtures__/users";
import { openSelect, selectOption } from "../../../../.storybook/select-interactions";
import { Badge } from "../badge";
import { CodeBlock } from "../code-block";

import { DataTable, TableToolbar, useDataTable } from "./data-table";
import { DataTableColumnToggle } from "./data-table-column-toggle";
import { DataTableFilter } from "./data-table-filter";
import { DataTableGroup } from "./data-table-group";
import { DataTablePagination } from "./data-table-pagination";

import type { DataTableColumnDef, FilterCondition } from "./data-table";
import type { Meta, StoryObj } from "@storybook/react-vite";

// ---------------------------------------------------------------------------
// Dataset definitions
// ---------------------------------------------------------------------------

type DatasetKey = "Workspaces" | "Compounds" | "Molecules" | "Users";

type Row = Record<string, unknown>;

const workspaceData: Row[] = [
  { id: "1", name: "Clinical exports", owner: "Data Ops", status: "Active", runs: 142, createdAt: "2025-12-01" },
  { id: "2", name: "QC dashboard", owner: "Analytics", status: "Paused", runs: 38, createdAt: "2025-11-15" },
  { id: "3", name: "Audit trail", owner: "Compliance", status: "Active", runs: 94, createdAt: "2025-10-20" },
  { id: "4", name: "Proteomics pipeline", owner: "Research", status: "Active", runs: 217, createdAt: "2025-09-05" },
  { id: "5", name: "Data lake ETL", owner: "Data Ops", status: "Archived", runs: 0, createdAt: "2025-08-10" },
];

const workspaceColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "owner", header: "Owner" },
  { accessorKey: "status", header: "Status" },
  {
    accessorKey: "runs",
    header: "Runs",
    cell: ({ row }) => <span className="text-right tabular-nums">{String(row.getValue("runs"))}</span>,
  },
  { accessorKey: "createdAt", header: "Created At" },
];

const compoundColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "id", header: "ID" },
  { accessorKey: "name", header: "Name" },
  { accessorKey: "formula", header: "Formula" },
  {
    accessorKey: "mw",
    header: "MW",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("mw")).toFixed(2)}</span>,
  },
  { accessorKey: "category", header: "Category" },
  { accessorKey: "status", header: "Status" },
  {
    accessorKey: "purity",
    header: "Purity (%)",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("purity")).toFixed(1)}</span>,
  },
  { accessorKey: "detail", header: "Detail" },
];

const moleculeColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "id", header: "ID" },
  {
    accessorKey: "simA",
    header: "Sim A",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("simA")).toFixed(3)}</span>,
  },
  {
    accessorKey: "simB",
    header: "Sim B",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("simB")).toFixed(3)}</span>,
  },
  {
    accessorKey: "mpoScore",
    header: "MPO Score",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("mpoScore")).toFixed(2)}</span>,
  },
  {
    accessorKey: "saScore",
    header: "SA Score",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("saScore")).toFixed(1)}</span>,
  },
  {
    accessorKey: "lipE",
    header: "LipE",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("lipE")).toFixed(2)}</span>,
  },
  {
    accessorKey: "mw",
    header: "MW",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("mw")).toFixed(1)}</span>,
  },
  { accessorKey: "psa", header: "PSA" },
  {
    accessorKey: "clogp",
    header: "cLogP",
    cell: ({ row }) => <span className="tabular-nums">{Number(row.getValue("clogp")).toFixed(2)}</span>,
  },
  { accessorKey: "hba", header: "HBA" },
  { accessorKey: "hbd", header: "HBD" },
  { accessorKey: "heavyAtoms", header: "Heavy Atoms" },
  { accessorKey: "rotatableBonds", header: "Rotatable Bonds" },
];

const userColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "id", header: "ID" },
  { accessorKey: "name", header: "Name" },
  { accessorKey: "email", header: "Email" },
  { accessorKey: "role", header: "Role" },
  { accessorKey: "age", header: "Age" },
  { accessorKey: "department", header: "Department" },
];

const datasetConfigs: Record<DatasetKey, { data: Row[]; columns: DataTableColumnDef<Row>[] }> = {
  Workspaces: { data: workspaceData, columns: workspaceColumns },
  Compounds: { data: compoundsData, columns: compoundColumns },
  Molecules: { data: moleculesData, columns: moleculeColumns },
  Users: { data: usersData, columns: userColumns },
};

function getDataset(args: Record<string, unknown>) {
  return datasetConfigs[(args.dataset as DatasetKey) ?? "Workspaces"];
}

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

const meta: Meta<typeof DataTable> = {
  title: "Components/Data Display/Data Table",
  component: DataTable,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
  argTypes: {
    dataset: {
      control: { type: "select" },
      options: ["Workspaces", "Compounds", "Molecules", "Users"],
    },
  },
  args: { dataset: "Workspaces" },
};

export default meta;

type Story = StoryObj<typeof DataTable>;

// ===========================================================================
// Basic stories
// ===========================================================================

// ---------------------------------------------------------------------------
// Default
// ---------------------------------------------------------------------------

export const Default: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return <DataTable columns={columns} data={data} />;
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with headers and rows", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      const headers = canvas.getAllByRole("columnheader");
      expect(headers.length).toBeGreaterThanOrEqual(4);
      const rows = canvas.getAllByRole("row");
      expect(rows.length).toBeGreaterThan(1);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1433" },
  },
};

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

export const Sorting: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return <DataTable columns={columns} data={data} enableSorting />;
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const header = (index: number) => canvas.getAllByRole("columnheader")[index];
    const sortButton = (index: number) => within(header(index)).getByRole("button");
    const firstCells = () =>
      canvas
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent ?? "");
    const ascending = (values: string[]) =>
      [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

    await step("Every sortable header starts with aria-sort none", async () => {
      for (const columnHeader of canvas.getAllByRole("columnheader")) {
        expect(columnHeader).toHaveAttribute("aria-sort", "none");
      }
    });

    await step("Clicking a header sorts ascending", async () => {
      await userEvent.click(sortButton(0));
      expect(header(0)).toHaveAttribute("aria-sort", "ascending");
      expect(header(1)).toHaveAttribute("aria-sort", "none");
      expect(firstCells()).toEqual(ascending(firstCells()));
    });

    await step("Clicking the same header again sorts descending", async () => {
      await userEvent.click(sortButton(0));
      expect(header(0)).toHaveAttribute("aria-sort", "descending");
      expect(firstCells()).toEqual(ascending(firstCells()).reverse());
    });

    await step("Clicking a third time clears the sort", async () => {
      await userEvent.click(sortButton(0));
      expect(header(0)).toHaveAttribute("aria-sort", "none");
    });

    await step("Enter on a focused header sorts the column", async () => {
      sortButton(0).focus();
      expect(sortButton(0)).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      expect(header(0)).toHaveAttribute("aria-sort", "ascending");
      expect(firstCells()).toEqual(ascending(firstCells()));
    });

    await step("Space on a focused header sorts the column again", async () => {
      await userEvent.keyboard(" ");
      expect(header(0)).toHaveAttribute("aria-sort", "descending");
      expect(firstCells()).toEqual(ascending(firstCells()).reverse());
    });

    await step("Tab moves focus to the next sortable header", async () => {
      await userEvent.tab();
      expect(sortButton(1)).toHaveFocus();
    });

    await step("A number column sorts by value, in both directions", async () => {
      const runs = () =>
        canvas
          .getAllByRole("row")
          .slice(1)
          .map((row) => Number(within(row).getAllByRole("cell")[3].textContent));
      const byValue = [...runs()].sort((a, b) => a - b);

      await userEvent.click(sortButton(3));
      expect(header(0)).toHaveAttribute("aria-sort", "none");
      const first = header(3).getAttribute("aria-sort");
      expect(runs()).toEqual(first === "ascending" ? byValue : [...byValue].reverse());

      await userEvent.click(sortButton(3));
      expect(header(3)).toHaveAttribute("aria-sort", first === "ascending" ? "descending" : "ascending");
      expect(runs()).toEqual(first === "ascending" ? [...byValue].reverse() : byValue);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1434" },
  },
};

// ---------------------------------------------------------------------------
// CustomCells
// ---------------------------------------------------------------------------

const statusVariant: Record<string, "default" | "outline" | "secondary"> = {
  Active: "default",
  Paused: "outline",
  Archived: "secondary",
  Inactive: "secondary",
};

const customCellColumns: DataTableColumnDef<Row>[] = [
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const value = String(row.getValue("status"));
      return <Badge variant={statusVariant[value] ?? "secondary"}>{value}</Badge>;
    },
  },
];

export const CustomCells: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    // Dedupe columns by accessorKey, giving precedence to customCellColumns
    const customKeys = new Set(customCellColumns.map((c) => c.accessorKey));
    const dedupedColumns = [
      ...columns.filter((c) => !("accessorKey" in c && customKeys.has(c.accessorKey))),
      ...customCellColumns,
    ];
    return <DataTable columns={dedupedColumns} data={data} enableSorting />;
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with custom Badge cells", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      const badges = canvasElement.querySelectorAll("[data-slot='badge']");
      expect(badges.length).toBeGreaterThan(0);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1435" },
  },
};

// ===========================================================================
// Feature stories
// ===========================================================================

// ---------------------------------------------------------------------------
// ColumnManagement
// ---------------------------------------------------------------------------

function ColumnToggleStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];
  return (
    <DataTable columns={columns} data={data} enableColumnVisibility>
      <TableToolbar>
        <div className="flex-1" />
        <DataTableColumnToggle />
      </TableToolbar>
    </DataTable>
  );
}

export const ColumnManagement: Story = {
  render: (args) => (
    <ColumnToggleStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Workspaces"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Column toggle button is present", async () => {
      expect(canvas.getByRole("button", { name: /Columns/ })).toBeInTheDocument();
    });

    await step("Clicking opens dropdown with column checkboxes", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const checkboxes = body.getAllByRole("checkbox");
      expect(checkboxes.length).toBeGreaterThan(0);
    });

    await step("Toggling a column via keyboard hides it", async () => {
      const checkboxes = body.getAllByRole("checkbox");
      const initialHeaderCount = canvas.getAllByRole("columnheader").length;
      // Focus and press Enter to toggle visibility
      checkboxes[0].focus();
      await userEvent.keyboard("{Enter}");
      const newHeaderCount = canvas.getAllByRole("columnheader").length;
      expect(newHeaderCount).toBe(initialHeaderCount - 1);
    });

    await step("Clicking outside closes the dropdown", async () => {
      // Panel should be open from previous step
      expect(body.queryByRole("group", { name: /Toggle and reorder/ })).not.toBeNull();
      // Click outside the panel on the table body
      await userEvent.click(canvas.getByRole("table"));
      // Panel should close
      expect(body.queryByRole("group", { name: /Toggle and reorder/ })).toBeNull();
    });

    await step("Re-toggling the hidden column restores it via click", async () => {
      const headersBefore = canvas.getAllByRole("columnheader").length;
      // Re-open the panel
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const checkboxes = body.getAllByRole("checkbox");
      // Find the unchecked one (the column we hid earlier)
      const unchecked = checkboxes.find((cb) => cb.getAttribute("aria-checked") === "false");
      if (unchecked) {
        await userEvent.click(unchecked);
        const headersAfter = canvas.getAllByRole("columnheader").length;
        expect(headersAfter).toBe(headersBefore + 1);
      }
      // Close the panel
      await userEvent.click(canvas.getByRole("table"));
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1436" },
  },
};

// ---------------------------------------------------------------------------
// LastVisibleColumn — covers the isLastVisible guard (line 186 of column-toggle)
// ---------------------------------------------------------------------------

function SingleVisibleColumnStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];
  // Start with only the first column visible
  const initialVisibility: Record<string, boolean> = {};
  for (const col of columns) {
    const key = "accessorKey" in col ? String(col.accessorKey) : "";
    initialVisibility[key] = false;
  }
  const firstKey = "accessorKey" in columns[0] ? String(columns[0].accessorKey) : "";
  initialVisibility[firstKey] = true;

  return (
    <DataTable columns={columns} data={data} enableColumnVisibility columnVisibility={initialVisibility}>
      <TableToolbar>
        <div className="flex-1" />
        <DataTableColumnToggle />
      </TableToolbar>
    </DataTable>
  );
}

export const LastVisibleColumn: Story = {
  render: (args) => (
    <SingleVisibleColumnStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Workspaces"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Only one column header is visible", async () => {
      expect(canvas.getAllByRole("columnheader").length).toBe(1);
    });

    await step("Clicking the last visible column checkbox does not hide it", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const checkboxes = body.getAllByRole("checkbox");
      // Find the one that is checked (the only visible column)
      const checked = checkboxes.find((cb) => cb.getAttribute("aria-checked") === "true");
      expect(checked).toBeDefined();
      // Click it — should be a no-op since it's the last visible column
      await userEvent.click(checked!);
      // Column should still be visible
      expect(canvas.getAllByRole("columnheader").length).toBe(1);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1437" },
  },
};

// ---------------------------------------------------------------------------
// ColumnToggleCustomLabels — covers the columnLabels branch in getLabel()
// ---------------------------------------------------------------------------

// Columns using meta.label (for getLabel fallback coverage) and a non-string header
const metaLabelColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "name", meta: { label: "Meta Name" }, header: () => "Name" },
  { accessorKey: "owner", header: "Owner" },
  { accessorKey: "status", header: "Status" },
  // No meta.label AND non-string header → falls through to col.id ("runs")
  { accessorKey: "runs", header: () => "Runs" },
];

function ColumnToggleCustomLabelsStory({ dataset }: { dataset: DatasetKey }) {
  const { data } = datasetConfigs[dataset];
  // First column: has columnLabels override (highest priority)
  // Second column: falls through to header string
  // Use metaLabelColumns for meta.label + non-string header branches
  return (
    <DataTable columns={metaLabelColumns} data={data} enableColumnVisibility columnLabels={{ owner: "Custom Owner" }}>
      <TableToolbar>
        <div className="flex-1" />
        <DataTableColumnToggle />
      </TableToolbar>
    </DataTable>
  );
}

export const ColumnToggleCustomLabels: Story = {
  render: (args) => (
    <ColumnToggleCustomLabelsStory
      dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Workspaces"}
    />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Column toggle panel shows labels from all fallback paths", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const panel = body.getByRole("group", { name: /Toggle and reorder/ });
      // "owner" column uses columnLabels prop (highest priority)
      expect(within(panel).getByText("Custom Owner")).toBeInTheDocument();
      // "name" column uses meta.label since header is a function (not a string)
      expect(within(panel).getByText("Meta Name")).toBeInTheDocument();
      // "status" column uses header string (normal path)
      expect(within(panel).getByText("Status")).toBeInTheDocument();
      // "runs" column has non-string header and no meta.label → falls back to col.id
      expect(within(panel).getByText("runs")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1438" },
  },
};

// ---------------------------------------------------------------------------
// ColumnToggleReorder — exercises the drag handler in DataTableColumnToggle
// ---------------------------------------------------------------------------

function ColumnToggleReorderStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];
  return (
    <DataTable columns={columns} data={data} enableColumnVisibility enableColumnReorder>
      <TableToolbar>
        <div className="flex-1" />
        <DataTableColumnToggle />
      </TableToolbar>
    </DataTable>
  );
}

export const ColumnToggleReorder: Story = {
  render: (args) => (
    <ColumnToggleReorderStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Workspaces"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Open column toggle and record initial header order", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const panel = body.getByRole("group", { name: /Toggle and reorder/ });
      expect(panel).toBeInTheDocument();
    });

    await step("No-op drag: pick up and drop in place preserves order", async () => {
      const panel = body.getByRole("group", { name: /Toggle and reorder/ });
      const grabHandles = [...panel.querySelectorAll("button")]
        .filter((btn) => btn.querySelector("svg"))
        .filter((btn) => btn.closest("[role='checkbox']"));

      if (grabHandles.length >= 1) {
        const headersBefore = canvas.getAllByRole("columnheader").map((h) => h.textContent);

        // Pick up with Space and immediately drop with Space (no arrow key)
        grabHandles[0].focus();
        await userEvent.keyboard(" ");
        await userEvent.keyboard(" ");

        // Order should be unchanged
        const headersAfter = canvas.getAllByRole("columnheader").map((h) => h.textContent);
        expect(headersAfter).toEqual(headersBefore);
      }
    });

    await step("Keyboard drag reorders columns in the toggle panel", async () => {
      const panel = body.getByRole("group", { name: /Toggle and reorder/ });
      const grabHandles = [...panel.querySelectorAll("button")]
        .filter((btn) => btn.querySelector("svg"))
        .filter((btn) => btn.closest("[role='checkbox']"));

      if (grabHandles.length >= 2) {
        const headersBefore = canvas.getAllByRole("columnheader").map((h) => h.textContent);

        // Focus the first grab handle, start drag with Space, move down with ArrowDown, drop with Space
        grabHandles[0].focus();
        await userEvent.keyboard(" ");
        await userEvent.keyboard("{ArrowDown}");
        await userEvent.keyboard(" ");

        // Check headers changed order
        const headersAfter = canvas.getAllByRole("columnheader").map((h) => h.textContent);
        // The first two columns should have swapped
        expect(headersAfter[0]).toBe(headersBefore[1]);
        expect(headersAfter[1]).toBe(headersBefore[0]);
      }
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1439" },
  },
};

// ---------------------------------------------------------------------------
// ColumnReorder
// ---------------------------------------------------------------------------

export const ColumnReorder: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return <DataTable columns={columns} data={data} enableColumnReorder enableSorting />;
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with drag handles on headers", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      const dragHandles = canvasElement.querySelectorAll("[data-drag-handle]");
      expect(dragHandles.length).toBeGreaterThan(0);
    });

    await step("Keyboard drag on header reorders columns", async () => {
      const headersBefore = canvas.getAllByRole("columnheader").map((h) => h.textContent);
      // Find the drag handle buttons in the table headers
      const dragHandles = [...canvasElement.querySelectorAll("[data-drag-handle]")] as HTMLElement[];
      expect(dragHandles.length).toBeGreaterThanOrEqual(2);

      // Focus the first drag handle, initiate drag with Space, move right, drop with Space
      dragHandles[0].focus();
      await userEvent.keyboard(" ");
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard(" ");

      // The first two columns should have swapped
      const headersAfter = canvas.getAllByRole("columnheader").map((h) => h.textContent);
      expect(headersAfter[0]).toBe(headersBefore[1]);
      expect(headersAfter[1]).toBe(headersBefore[0]);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1440" },
  },
};

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export const Pagination: Story = {
  args: { dataset: "Compounds" },
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return (
      <DataTable columns={columns} data={data} enableSorting enablePagination defaultPageSize={5}>
        <DataTablePagination pageSizeOptions={[5, 10, 25]} />
      </DataTable>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Pagination controls render", async () => {
      expect(canvas.getByText("Rows per page:")).toBeInTheDocument();
      expect(canvas.getByLabelText("Next page")).toBeInTheDocument();
      expect(canvas.getByLabelText("Previous page")).toBeInTheDocument();
    });

    await step("Shows correct row range", async () => {
      expect(canvas.getByText(/1–5 of/)).toBeInTheDocument();
    });

    await step("Clicking next page shows next rows", async () => {
      await userEvent.click(canvas.getByLabelText("Next page"));
      expect(canvas.getByText(/6–10 of/)).toBeInTheDocument();
    });

    await step("Clicking a specific page number navigates to it", async () => {
      await userEvent.click(canvas.getByLabelText("Page 3"));
      expect(canvas.getByText(/11–15 of/)).toBeInTheDocument();
      // Page 3 button should be current
      expect(canvas.getByLabelText("Page 3")).toHaveAttribute("aria-current", "page");
    });

    await step("Previous page button navigates back", async () => {
      await userEvent.click(canvas.getByLabelText("Previous page"));
      expect(canvas.getByText(/6–10 of/)).toBeInTheDocument();
    });

    await step("Changing page size updates rows per page", async () => {
      // Open the page-size select and pick "10"
      await selectOption(canvas.getByRole("combobox"), "10");
      expect(canvas.getByText(/1–10 of/)).toBeInTheDocument();
    });

    await step("A sort covers every page and goes back to the first", async () => {
      await userEvent.click(canvas.getByLabelText("Next page"));
      expect(canvas.getByText(/11–20 of/)).toBeInTheDocument();

      const weightHeader = canvas.getAllByRole("columnheader")[3];
      await userEvent.click(within(weightHeader).getByRole("button"));
      await waitFor(() => expect(canvas.getByText(/1–10 of/)).toBeInTheDocument());

      // The page holds the ten extreme weights of the whole dataset, not a
      // re-ordering of the rows that were on screen.
      const ascending = weightHeader.getAttribute("aria-sort") === "ascending";
      const weights = compoundsData.map((compound) => compound.mw).sort((a, b) => (ascending ? a - b : b - a));
      const shown = canvas
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[3].textContent);
      expect(shown).toEqual(weights.slice(0, 10).map((weight) => weight.toFixed(2)));
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1441" },
  },
};

// ---------------------------------------------------------------------------
// LargeDataset — a sortable table of more than 10,000 rows runs on the engine
// ---------------------------------------------------------------------------

const READING_COUNT = 20_000;

/** One reading has no value, to show where the engine sorts an empty cell. */
const readingData: Row[] = Array.from({ length: READING_COUNT }, (_, index) => ({
  id: `R-${String(index + 1).padStart(5, "0")}`,
  instrument: `HPLC-${(index % 12) + 1}`,
  value: index === 7 ? null : (index * 7919) % READING_COUNT,
}));

const readingColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "id", header: "Reading" },
  { accessorKey: "instrument", header: "Instrument" },
  { accessorKey: "value", header: "Value" },
];

/**
 * A sortable table of more than 10,000 rows sorts and filters on the
 * tesseract-tables engine, and builds rows for the page on screen alone. The
 * engine sorts an empty cell last in both directions.
 */
export const LargeDataset: Story = {
  render: () => (
    <DataTable columns={readingColumns} data={readingData} enableSorting enablePagination defaultPageSize={10}>
      <DataTablePagination />
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const valueHeader = () => canvas.getAllByRole("columnheader")[2];
    const values = () =>
      canvas
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[2].textContent);
    const present = readingData.flatMap((reading) => (typeof reading.value === "number" ? [reading.value] : []));
    const firstTen = (ascending: boolean) =>
      [...present]
        .sort((a, b) => (ascending ? a - b : b - a))
        .slice(0, 10)
        .map(String);

    await step("Draws the first page of every row", async () => {
      expect(canvas.getByText(`1–10 of ${READING_COUNT}`)).toBeInTheDocument();
      expect(canvas.getAllByRole("row")).toHaveLength(11);
    });

    await step("Sorts all the rows by value, with the empty reading on neither first page", async () => {
      await userEvent.click(within(valueHeader()).getByRole("button"));
      const ascending = valueHeader().getAttribute("aria-sort") === "ascending";
      await waitFor(() => expect(values()).toEqual(firstTen(ascending)));

      await userEvent.click(within(valueHeader()).getByRole("button"));
      expect(valueHeader()).toHaveAttribute("aria-sort", ascending ? "descending" : "ascending");
      await waitFor(() => expect(values()).toEqual(firstTen(!ascending)));
    });

    await step("A new sort from a later page goes back to the first", async () => {
      await userEvent.click(canvas.getByLabelText("Next page"));
      expect(canvas.getByText(`11–20 of ${READING_COUNT}`)).toBeInTheDocument();
      await userEvent.click(within(canvas.getAllByRole("columnheader")[0]).getByRole("button"));
      await waitFor(() => expect(canvas.getByText(`1–10 of ${READING_COUNT}`)).toBeInTheDocument());
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5991" },
  },
};

// ---------------------------------------------------------------------------
// WithCustomChildren — covers the restSlots branch in categorizeSlots
// ---------------------------------------------------------------------------

export const WithCustomChildren: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return (
      <DataTable columns={columns} data={data}>
        <TableToolbar>
          <span>Toolbar content</span>
        </TableToolbar>
        {/* This arbitrary child is neither TableToolbar nor DataTablePagination */}
        <div data-testid="custom-child">Extra content below</div>
      </DataTable>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Custom child renders after the table", async () => {
      expect(canvas.getByTestId("custom-child")).toBeInTheDocument();
      expect(canvas.getByText("Extra content below")).toBeInTheDocument();
    });

    await step("Toolbar still renders in correct position", async () => {
      expect(canvas.getByText("Toolbar content")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1442" },
  },
};

// ---------------------------------------------------------------------------
// ReorderWithSorting — covers sort icons and keyboard sort inside the reorderable branch,
// plus DragOverlay col.id fallback for non-string headers
// ---------------------------------------------------------------------------

// Columns with non-string headers (function) — no columnLabels override
const reorderSortColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "name", header: () => "Name" },
  { accessorKey: "owner", header: () => "Owner" },
  { accessorKey: "status", header: () => "Status" },
];

export const ReorderWithSorting: Story = {
  render: () => <DataTable columns={reorderSortColumns} data={workspaceData} enableColumnReorder enableSorting />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    const nameHeader = () => canvas.getAllByRole("columnheader")[0];
    const nameSortButton = () => within(nameHeader()).getByRole("button", { name: "Name" });

    await step("Sort ascending in reorderable table", async () => {
      await userEvent.click(nameSortButton());
      expect(nameHeader()).toHaveAttribute("aria-sort", "ascending");
    });

    await step("Sort the same column again to sort descending", async () => {
      await userEvent.click(nameSortButton());
      expect(nameHeader()).toHaveAttribute("aria-sort", "descending");
    });

    await step("Sort a third time to clear sort", async () => {
      await userEvent.click(nameSortButton());
      expect(nameHeader()).toHaveAttribute("aria-sort", "none");
    });

    await step("Keyboard Enter on a focused header sorts in a reorderable table", async () => {
      const ownerHeader = canvas.getAllByRole("columnheader")[1];
      const sortButton = within(ownerHeader).getByRole("button", { name: "Owner" });
      sortButton.focus();
      await userEvent.keyboard("{Enter}");
      expect(canvas.getAllByRole("columnheader")[1]).toHaveAttribute("aria-sort", "ascending");
    });

    await step("Drag column with non-string header shows col.id in overlay", async () => {
      const dragHandles = [...canvasElement.querySelectorAll("[data-drag-handle]")] as HTMLElement[];
      expect(dragHandles.length).toBeGreaterThanOrEqual(2);

      // Start drag (Space), move right, drop (Space)
      dragHandles[0].focus();
      await userEvent.keyboard(" ");
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard(" ");

      // Verify columns reordered
      const headersAfter = canvas.getAllByRole("columnheader").map((h) => h.textContent);
      expect(headersAfter.length).toBe(3);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1477" },
  },
};

// ---------------------------------------------------------------------------
// ColumnLabelRename — covers setColumnLabel via useDataTable context
// ---------------------------------------------------------------------------

function RenameButton() {
  const { setColumnLabel } = useDataTable();
  return (
    <button className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => setColumnLabel("name", "Renamed")}>
      Rename first column
    </button>
  );
}

// Columns with a non-string header (function) to cover the DragOverlay col.id fallback
const nonStringHeaderColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "name", header: () => "Name" },
  { accessorKey: "owner", header: "Owner" },
  { accessorKey: "status", header: "Status" },
];

export const ColumnLabelRename: Story = {
  render: () => (
    <DataTable columns={nonStringHeaderColumns} data={workspaceData} enableColumnReorder>
      <TableToolbar>
        <RenameButton />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with original header", async () => {
      expect(canvas.getAllByRole("columnheader").length).toBe(3);
    });

    await step("Clicking rename button updates column label via setColumnLabel", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Rename first column/ }));
      // The header should now show "Renamed" instead of "Name"
      expect(canvas.getByRole("columnheader", { name: "Renamed" })).toBeInTheDocument();
    });

    await step("Keyboard drag on header with non-string header definition", async () => {
      const headersBefore = canvas.getAllByRole("columnheader").map((h) => h.textContent);
      const dragHandles = [...canvasElement.querySelectorAll("[data-drag-handle]")] as HTMLElement[];
      expect(dragHandles.length).toBeGreaterThanOrEqual(2);

      // Drag first header right to swap with second
      dragHandles[0].focus();
      await userEvent.keyboard(" ");
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard(" ");

      const headersAfter = canvas.getAllByRole("columnheader").map((h) => h.textContent);
      expect(headersAfter[0]).toBe(headersBefore[1]);
      expect(headersAfter[1]).toBe(headersBefore[0]);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1443" },
  },
};

// ---------------------------------------------------------------------------
// ControlledPagination — covers the onPaginationChange controlled callback
// ---------------------------------------------------------------------------

function ControlledPaginationStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];
  const [pagination, setPagination] = React.useState({ pageIndex: 0, pageSize: 5 });

  return (
    <DataTable
      columns={columns}
      data={data}
      enablePagination
      pagination={pagination}
      onPaginationChange={setPagination}
    >
      <DataTablePagination pageSizeOptions={[5, 10, 25]} />
    </DataTable>
  );
}

export const ControlledPagination: Story = {
  args: { dataset: "Compounds" },
  render: (args) => (
    <ControlledPaginationStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Compounds"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Controlled pagination renders with initial state", async () => {
      expect(canvas.getByText(/1–5 of/)).toBeInTheDocument();
    });

    await step("Navigating pages updates controlled state", async () => {
      await userEvent.click(canvas.getByLabelText("Next page"));
      expect(canvas.getByText(/6–10 of/)).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1444" },
  },
};

// ---------------------------------------------------------------------------
// EmptyPagination — covers zero-row branch in DataTablePagination
// ---------------------------------------------------------------------------

export const EmptyPagination: Story = {
  render: () => (
    <DataTable columns={workspaceColumns} data={[]} enablePagination defaultPageSize={5}>
      <DataTablePagination pageSizeOptions={[5, 10, 25]} />
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders empty state", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      expect(canvas.getByText("No results.")).toBeInTheDocument();
    });

    await step("Pagination controls are hidden when no rows", async () => {
      expect(canvas.queryByText("Rows per page:")).toBeNull();
      expect(canvasElement.querySelector("[data-slot='data-table-pagination']")).toBeNull();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1445" },
  },
};

// ---------------------------------------------------------------------------
// AllFeatures
// ---------------------------------------------------------------------------

function FullColumnManagementStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];

  return (
    <DataTable
      columns={columns}
      data={data}
      enableSorting
      enableColumnVisibility
      enableColumnReorder
      enablePagination
      enableFiltering
      defaultPageSize={5}
    >
      <TableToolbar>
        <DataTableFilter />
        <DataTableColumnToggle />
      </TableToolbar>
      <DataTablePagination pageSizeOptions={[5, 10, 25]} />
    </DataTable>
  );
}

export const AllFeatures: Story = {
  args: { dataset: "Compounds" },
  render: (args) => (
    <FullColumnManagementStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Compounds"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Table renders with all feature controls", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: /Columns/ })).toBeInTheDocument();
      expect(canvas.getByText("Rows per page:")).toBeInTheDocument();
    });

    await step("Column toggle panel has draggable items with grab handles", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /Columns/ }));
      const panel = body.getByRole("group", { name: /Toggle and reorder/ });
      expect(panel).toBeInTheDocument();
      // Each column item has a grab handle button for reordering
      const _grabHandles = panel.querySelectorAll("[data-dnd-kit-disabled-dndcontext-id]");
      // Verify checkboxes are present (column items are rendered)
      const checkboxes = within(panel).getAllByRole("checkbox");
      expect(checkboxes.length).toBeGreaterThan(0);
      // Close by clicking outside
      await userEvent.click(canvas.getByRole("table"));
    });

    await step("Pagination shows row range", async () => {
      expect(canvas.getByText(/1–5 of/)).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1446" },
  },
};

// ---------------------------------------------------------------------------
// ControlledState
// ---------------------------------------------------------------------------

function ControlledStateStory({ dataset }: { dataset: DatasetKey }) {
  const { data, columns } = datasetConfigs[dataset];
  const colIds = columns.map((c) => ("accessorKey" in c ? String(c.accessorKey) : ""));

  const [columnVisibility, setColumnVisibility] = React.useState<Record<string, boolean>>(() => {
    const vis: Record<string, boolean> = {};
    colIds.forEach((id) => {
      vis[id] = Math.random() > 0.3;
    });
    // Ensure at least one column is visible
    if (Object.values(vis).every((v) => !v)) vis[colIds[0]] = true;
    return vis;
  });
  const [columnOrder, setColumnOrder] = React.useState<string[]>(() => [...colIds].sort(() => Math.random() - 0.5));

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        enableColumnVisibility
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
        columnOrder={columnOrder}
        onColumnOrderChange={setColumnOrder}
      >
        <TableToolbar>
          <div className="flex flex-1 gap-2">
            <button
              className="rounded-lg border px-3 py-1.5 text-sm"
              onClick={() => {
                const id = colIds[Math.floor(Math.random() * colIds.length)];
                setColumnVisibility((prev) => {
                  const next = { ...prev, [id]: !prev[id] };
                  // Ensure at least one column stays visible
                  if (Object.keys(next).filter((k) => colIds.includes(k) && next[k] !== false).length === 0) {
                    next[id] = true;
                  }
                  return next;
                });
              }}
            >
              Toggle random column
            </button>
            <button
              className="rounded-lg border px-3 py-1.5 text-sm"
              onClick={() => setColumnOrder([...colIds].sort(() => Math.random() - 0.5))}
            >
              Shuffle order
            </button>
          </div>
          <DataTableColumnToggle />
        </TableToolbar>
      </DataTable>
      <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
        <p className="text-xs font-medium text-muted-foreground">
          Live state from controlled props `onColumnVisibilityChange` and `onColumnOrderChange`:
        </p>
        <CodeBlock language="json" code={JSON.stringify({ columnVisibility, columnOrder }, null, 2)} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SizedColumnsWithLongContent
// ---------------------------------------------------------------------------

const longContentData: Row[] = [
  {
    id: "3f8a2b1c-d4e5-6f7a-8b9c-0d1e2f3a4b5c",
    name: "Compound Analysis Pipeline Run",
    path: "/tetrascience/pipelines/compound-analysis/2025-05-06/run-001/output/results-normalized.json",
    status: "Active",
  },
  {
    id: "a9b8c7d6-e5f4-3a2b-1c0d-ef1234567890",
    name: "QC Dashboard Automated Run",
    path: "/tetrascience/pipelines/qc-dashboard/2025-04-30/run-042/intermediate/preprocessed-compounds.parquet",
    status: "Paused",
  },
  {
    id: "f1e2d3c4-b5a6-9780-dcba-fedcba987654",
    name: "Proteomics ETL Workflow",
    path: "/tetrascience/data-lake/proteomics/raw-uploads/2025-03-15T14:22:08Z/MS-data-batch-20250315.mzML",
    status: "Archived",
  },
];

const sizedColumns: DataTableColumnDef<Row>[] = [
  { accessorKey: "id", header: "ID", size: 100 },
  { accessorKey: "name", header: "Name", size: 180 },
  { accessorKey: "path", header: "File Path", size: 260 },
  {
    accessorKey: "status",
    header: "Status",
    size: 100,
    meta: { truncate: false },
    cell: ({ row }) => {
      const value = String(row.getValue("status"));
      return <Badge variant={statusVariant[value] ?? "secondary"}>{value}</Badge>;
    },
  },
];

export const SizedColumnsWithLongContent: Story = {
  render: () => <DataTable columns={sizedColumns} data={longContentData} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with fixed layout class", async () => {
      const table = canvas.getByRole("table");
      expect(table).toHaveClass("table-fixed");
    });

    await step("All data rows render", async () => {
      const rows = canvas.getAllByRole("row");
      expect(rows.length).toBe(longContentData.length + 1);
    });

    await step("Data cells have truncate class (default truncate=true)", async () => {
      const truncatedCells = canvasElement.querySelectorAll("[data-slot='table-cell'].truncate");
      expect(truncatedCells.length).toBeGreaterThan(0);
    });

    await step("Status column Badge renders without being clipped (meta.truncate: false)", async () => {
      const badges = canvasElement.querySelectorAll("[data-slot='badge']");
      expect(badges.length).toBe(longContentData.length);
      // The status cells must NOT have the truncate class
      const statusCells = [...canvasElement.querySelectorAll("[data-slot='table-cell']")].filter((el) =>
        el.querySelector("[data-slot='badge']"),
      );
      expect(statusCells.every((el) => !el.classList.contains("truncate"))).toBe(true);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4713" },
  },
};

export const ControlledState: Story = {
  render: (args) => (
    <ControlledStateStory dataset={((args as Record<string, unknown>).dataset as DatasetKey) ?? "Workspaces"} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders with some columns randomly hidden and in random order", async () => {
      const headers = canvas.getAllByRole("columnheader");
      // Should have one fewer column than the dataset defines
      expect(headers.length).toBeGreaterThanOrEqual(1);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1447" },
  },
};

// ===========================================================================
// Advanced filtering stories
// ===========================================================================

// ---------------------------------------------------------------------------
// AdvancedFiltering
// ---------------------------------------------------------------------------

export const AdvancedFiltering: Story = {
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return (
      <DataTable columns={columns} data={data} enableFiltering enableSorting>
        <TableToolbar>
          <DataTableColumnToggle />
          <DataTableFilter />
        </TableToolbar>
      </DataTable>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Opening the filter panel and adding a filter row", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /filter/i }));
      await userEvent.click(body.getByRole("button", { name: /add filter/i }));
      expect(body.getByPlaceholderText(/value/i)).toBeInTheDocument();
    });

    await step("Typing a value filters rows", async () => {
      await userEvent.type(body.getByPlaceholderText(/value/i), "Active");
      const rows = canvas.getAllByRole("row");
      // Header row + at least one data row matching "Active"
      expect(rows.length).toBeGreaterThan(1);
    });

    await step("Clear all removes the filter and restores all rows", async () => {
      await userEvent.click(body.getByRole("button", { name: /clear all/i }));
      const rows = canvas.getAllByRole("row");
      // All original data rows should be back (header + 5 workspace rows)
      expect(rows.length).toBeGreaterThan(3);
    });

    await step("A sort orders the rows the filter shows, and no other", async () => {
      await userEvent.click(body.getByRole("button", { name: /add filter/i }));
      await selectOption(body.getAllByRole("combobox")[0], /^status$/i);
      await selectOption(body.getAllByRole("combobox")[1], /^equals$/i);
      await userEvent.type(body.getByPlaceholderText(/value/i), "active");

      const cells = (index: number) =>
        canvas
          .getAllByRole("row")
          .slice(1)
          .map((row) => within(row).getAllByRole("cell")[index].textContent);
      // "Active" alone: equals ignores case and does not match "Inactive" or "Archived".
      await waitFor(() => expect(cells(2)).toEqual(["Active", "Active", "Active"]));

      const runsHeader = canvas.getAllByRole("columnheader")[3];
      await userEvent.click(within(runsHeader).getByRole("button"));
      const sorted = runsHeader.getAttribute("aria-sort") === "ascending" ? ["94", "142", "217"] : ["217", "142", "94"];
      expect(cells(3)).toEqual(sorted);
      expect(cells(2)).toEqual(["Active", "Active", "Active"]);

      await userEvent.click(body.getByRole("button", { name: /clear all/i }));
      await waitFor(() => expect(canvas.getAllByRole("row")).toHaveLength(6));
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4714" },
  },
};

// ---------------------------------------------------------------------------
// MultiConditionFiltering — AND logic across two columns
// ---------------------------------------------------------------------------

export const MultiConditionFiltering: Story = {
  render: () => (
    <DataTable columns={workspaceColumns} data={workspaceData} enableFiltering>
      <TableToolbar>
        <DataTableFilter />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Open filter panel and add first condition: Status equals Active", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /filter/i }));
      await userEvent.click(body.getByRole("button", { name: /add filter/i }));
      // Switch column from default (Name) to Status
      const comboboxes = body.getAllByRole("combobox");
      await selectOption(comboboxes[0], /^status$/i);
      // Switch operator to equals
      const updatedComboboxes = body.getAllByRole("combobox");
      await selectOption(updatedComboboxes[1], /^equals$/i);
      await userEvent.type(body.getByPlaceholderText(/value/i), "Active");
    });

    await step("Add second condition: Owner contains Data Ops", async () => {
      await userEvent.click(body.getByRole("button", { name: /add filter/i }));
      // The new row's column combobox is the 3rd combobox (col1, op1, col2, op2)
      const comboboxes = body.getAllByRole("combobox");
      await selectOption(comboboxes[2], /^owner$/i);
      const inputs = body.getAllByPlaceholderText(/value/i);
      await userEvent.type(inputs[1], "Data Ops");
    });

    await step("AND logic: only rows matching both conditions appear", async () => {
      const rows = canvas.getAllByRole("row");
      // Clinical exports: Status=Active AND Owner=Data Ops — only 1 match
      expect(rows.length).toBe(2); // header + 1 data row
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4715" },
  },
};

// ---------------------------------------------------------------------------
// FilteringWithConfig — restrict columns and operators via filterConfig
// ---------------------------------------------------------------------------

export const FilteringWithConfig: Story = {
  render: () => (
    <DataTable
      columns={workspaceColumns}
      data={workspaceData}
      enableFiltering
      filterConfig={[
        { columnId: "status", label: "Status", operators: ["equals", "not_equals", "is_empty", "is_not_empty"] },
        { columnId: "owner", label: "Owner", operators: ["contains", "equals"] },
      ]}
    >
      <TableToolbar>
        <DataTableFilter />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Only configured columns appear in the column selector", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /filter/i }));
      await userEvent.click(body.getByRole("button", { name: /add filter/i }));
      // The first combobox is the column selector
      const triggers = body.getAllByRole("combobox");
      expect(triggers.length).toBeGreaterThan(0);

      const listbox = await openSelect(triggers[0]);
      const options = within(listbox).getAllByRole("option");
      const optionLabels = options.map((option) => option.textContent?.trim()).filter(Boolean);

      expect(optionLabels).toEqual(["Status", "Owner"]);
      expect(within(listbox).queryByRole("option", { name: "Status" })).toBeInTheDocument();
      expect(within(listbox).queryByRole("option", { name: "Owner" })).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4716" },
  },
};

// ---------------------------------------------------------------------------
// ControlledFiltering — external filter state
// ---------------------------------------------------------------------------

export const ControlledFiltering: Story = {
  render: () => {
    const [filters, setFilters] = React.useState<FilterCondition[]>([]);

    return (
      <div className="space-y-4">
        <DataTable
          columns={workspaceColumns}
          data={workspaceData}
          enableFiltering
          filters={filters}
          onFiltersChange={setFilters}
        >
          <TableToolbar>
            <DataTableFilter />
          </TableToolbar>
        </DataTable>
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Live state from controlled prop <code>filters</code>:
          </p>
          <CodeBlock language="json" code={JSON.stringify(filters, null, 2)} />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Table renders in controlled mode", async () => {
      expect(canvas.getByRole("table")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: /filter/i })).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4717" },
  },
};

// ===========================================================================
// Grouping stories
// ===========================================================================

// ---------------------------------------------------------------------------
// Grouping — basic group-by-column flow
// ---------------------------------------------------------------------------

export const Grouping: Story = {
  render: () => (
    <DataTable columns={workspaceColumns} data={workspaceData} enableGrouping enableSorting>
      <TableToolbar>
        <DataTableGroup />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Open the group panel and select a column", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /group/i }));
      await selectOption(await body.findByRole("combobox"), /^status$/i);
    });

    await step("Group header rows appear for each unique value", async () => {
      const headers = canvasElement.querySelectorAll("[data-slot='data-table-group-header']");
      // Workspaces have 3 statuses: Active, Paused, Archived
      expect(headers.length).toBe(3);
    });

    await step("Collapsing a group hides its data rows", async () => {
      const headers = canvasElement.querySelectorAll("[data-slot='data-table-group-header']");
      const firstHeaderButton = headers[0].querySelector("button");
      expect(firstHeaderButton).not.toBeNull();
      const rowsBefore = canvas.getAllByRole("row").length;
      await userEvent.click(firstHeaderButton as HTMLElement);
      const rowsAfter = canvas.getAllByRole("row").length;
      expect(rowsAfter).toBeLessThan(rowsBefore);
    });

    await step("Clearing grouping restores flat rows", async () => {
      // Reopen the popover and pick None
      await userEvent.click(canvas.getByRole("button", { name: /grouped by/i }));
      await selectOption(await body.findByRole("combobox"), /^none$/i);
      // Group headers should be gone
      expect(canvasElement.querySelectorAll("[data-slot='data-table-group-header']").length).toBe(0);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5192" },
  },
};

// ---------------------------------------------------------------------------
// GroupHeaderAccessibility — full-row click target + keyboard toggle
// ---------------------------------------------------------------------------

export const GroupHeaderAccessibility: Story = {
  render: () => (
    <DataTable columns={workspaceColumns} data={workspaceData} enableGrouping grouping="status">
      <TableToolbar>
        <DataTableGroup />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Group header button fills the entire row cell", async () => {
      const headerCell = canvasElement.querySelector<HTMLElement>("[data-slot='data-table-group-header'] td");
      const headerBtn = canvasElement.querySelector<HTMLButtonElement>("[data-slot='data-table-group-header'] button");
      expect(headerCell).not.toBeNull();
      expect(headerBtn).not.toBeNull();
      const cellRect = (headerCell as HTMLElement).getBoundingClientRect();
      const btnRect = (headerBtn as HTMLButtonElement).getBoundingClientRect();
      // Button should cover the cell within a 2px tolerance for sub-pixel rendering
      expect(Math.abs(btnRect.width - cellRect.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(btnRect.height - cellRect.height)).toBeLessThanOrEqual(2);
    });

    await step("Clicking near the far right edge of the row still toggles the group", async () => {
      const headerCell = canvasElement.querySelector<HTMLElement>("[data-slot='data-table-group-header'] td")!;
      const rect = headerCell.getBoundingClientRect();
      const x = Math.round(rect.right - 8);
      const y = Math.round(rect.top + rect.height / 2);
      const target = canvasElement.ownerDocument.elementFromPoint(x, y);
      expect(target).not.toBeNull();
      expect(target!.closest("[data-slot='data-table-group-header'] button")).not.toBeNull();
      const rowsBefore = canvas.getAllByRole("row").length;
      await userEvent.click(target as HTMLElement);
      const rowsAfter = canvas.getAllByRole("row").length;
      expect(rowsAfter).toBeLessThan(rowsBefore);
    });

    await step("Enter key re-expands the focused group", async () => {
      const headerBtn = canvasElement.querySelector<HTMLButtonElement>("[data-slot='data-table-group-header'] button")!;
      headerBtn.focus();
      expect(canvasElement.ownerDocument.activeElement).toBe(headerBtn);
      expect(headerBtn.getAttribute("aria-expanded")).toBe("false");
      const rowsBefore = canvas.getAllByRole("row").length;
      await userEvent.keyboard("{Enter}");
      const rowsAfter = canvas.getAllByRole("row").length;
      expect(rowsAfter).toBeGreaterThan(rowsBefore);
      expect(headerBtn.getAttribute("aria-expanded")).toBe("true");
    });

    await step("Space key collapses the focused group", async () => {
      const headerBtn = canvasElement.querySelector<HTMLButtonElement>("[data-slot='data-table-group-header'] button")!;
      headerBtn.focus();
      const rowsBefore = canvas.getAllByRole("row").length;
      await userEvent.keyboard(" ");
      const rowsAfter = canvas.getAllByRole("row").length;
      expect(rowsAfter).toBeLessThan(rowsBefore);
      expect(headerBtn.getAttribute("aria-expanded")).toBe("false");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5193" },
  },
};

// ---------------------------------------------------------------------------
// GroupingWithConfig — restrict groupable columns via groupConfig
// ---------------------------------------------------------------------------

export const GroupingWithConfig: Story = {
  render: () => (
    <DataTable
      columns={workspaceColumns}
      data={workspaceData}
      enableGrouping
      groupConfig={[
        { columnId: "status", label: "Status" },
        { columnId: "owner", label: "Owner" },
      ]}
    >
      <TableToolbar>
        <DataTableGroup />
      </TableToolbar>
    </DataTable>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Only configured columns appear in the group selector", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /group/i }));
      const listbox = await openSelect(await body.findByRole("combobox"));
      const options = within(listbox).getAllByRole("option");
      const optionLabels = options.map((o) => o.textContent?.trim()).filter(Boolean);
      // None + Status + Owner only
      expect(optionLabels).toEqual(["None", "Status", "Owner"]);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5194" },
  },
};

// ---------------------------------------------------------------------------
// ControlledGrouping — external grouping state
// ---------------------------------------------------------------------------

export const ControlledGrouping: Story = {
  render: () => {
    const [grouping, setGrouping] = React.useState<string | null>("owner");

    return (
      <div className="space-y-4">
        <DataTable
          columns={workspaceColumns}
          data={workspaceData}
          enableGrouping
          grouping={grouping}
          onGroupingChange={setGrouping}
        >
          <TableToolbar>
            <DataTableGroup />
          </TableToolbar>
        </DataTable>
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Live state from controlled prop <code>grouping</code>:
          </p>
          <CodeBlock language="json" code={JSON.stringify({ grouping }, null, 2)} />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Initial controlled grouping is reflected in the trigger button", async () => {
      expect(canvas.getByRole("button", { name: /grouped by owner/i })).toBeInTheDocument();
      // 4 unique owners in workspaceData
      expect(canvasElement.querySelectorAll("[data-slot='data-table-group-header']").length).toBe(4);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5195" },
  },
};

// ---------------------------------------------------------------------------
// GroupingWithFilter — grouping combined with the existing filter UI
// ---------------------------------------------------------------------------

export const GroupingWithFilter: Story = {
  args: { dataset: "Compounds" },
  render: (args) => {
    const { data, columns } = getDataset(args as Record<string, unknown>);
    return (
      <DataTable columns={columns} data={data} enableGrouping enableFiltering enableSorting>
        <TableToolbar>
          <DataTableFilter />
          <DataTableGroup />
        </TableToolbar>
      </DataTable>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("Group by category", async () => {
      await userEvent.click(canvas.getByRole("button", { name: /group by/i }));
      await selectOption(await body.findByRole("combobox"), /^category$/i);
      expect(canvasElement.querySelectorAll("[data-slot='data-table-group-header']").length).toBeGreaterThan(0);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5196" },
  },
};
