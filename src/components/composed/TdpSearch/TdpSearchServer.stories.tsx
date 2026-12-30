import React, { useEffect } from "react";
import { expect, within } from "storybook/test";

import { TdpSearch } from "./TdpSearch";
import { mockSearchResponse } from "./TdpSearch.mocks";

import type { TdpSearchBarRenderProps, TdpSearchColumn, TdpSearchFilter } from "./types";
import type { Meta, StoryObj } from "@storybook/react-vite";

const DemoSearchBar: React.FC<TdpSearchBarRenderProps> = ({ query, setQuery, onSearch, isLoading, placeholder }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
    <div
      style={{
        display: "flex",
        flex: 1,
        alignItems: "center",
        gap: 8,
        padding: "6px 12px",
        border: "1px solid var(--border, #d1d5db)",
        borderRadius: 20,
        background: "var(--card, #f9fafb)",
      }}
    >
      <span style={{ fontSize: 14 }}>🔍</span>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onSearch()}
        placeholder={placeholder}
        style={{ flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 14 }}
      />
      {query && (
        <button
          onClick={() => setQuery("")}
          style={{
            border: "none",
            background: "none",
            cursor: "pointer",
            fontSize: 16,
            lineHeight: 1,
          }}
        >
          x
        </button>
      )}
    </div>
    <button
      onClick={onSearch}
      disabled={!query?.trim() || isLoading}
      style={{
        padding: "7px 18px",
        borderRadius: 20,
        border: "none",
        background: "var(--prinary, #4f46e5)",
        color: "#fff",
        fontSize: 14,
        fontWeight: 600,
        cursor: "pointer",
        opacity: !query?.trim() || isLoading ? 0.5 : 1,
      }}
    >
      {isLoading ? "…" : "Search"}
    </button>
  </div>
);

/** Mock /api/search so server-side stories work without a backend. */
const withMockFetch = (Story: React.ComponentType) => {
  const MockWrapper = () => {
    useEffect(() => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url: RequestInfo | URL, options?: RequestInit) => {
        const urlString = url.toString();
        if (urlString.includes("/api/search")) {
          await new Promise((resolve) => setTimeout(resolve, 400));

          let hits = mockSearchResponse.hits.hits;

          try {
            const body = JSON.parse((options?.body as string) ?? "{}");
            const expressions: Array<{ field?: string; operator?: string; value?: any }> = body.expression?.e ?? [];
            const fieldFilters = expressions.filter((e) => e.field && e.operator === "eq");

            if (fieldFilters.length > 0) {
              hits = hits.filter((hit) => fieldFilters.every((f) => hit._source?.[f.field!] === f.value));
            }
          } catch {
            // malformed body — return all hits
          }

          const filtered = {
            ...mockSearchResponse,
            hits: {
              ...mockSearchResponse.hits,
              total: { value: hits.length, relation: "eq" as const },
              hits,
            },
          };

          return new Response(JSON.stringify(filtered), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return originalFetch(url, options);
      };
      return () => {
        globalThis.fetch = originalFetch;
      };
    }, []);
    return <Story />;
  };
  return <MockWrapper />;
};

const columns: TdpSearchColumn[] = [
  { key: "id", header: "ID", width: "120px" },
  { key: "filePath", header: "File Path", sortable: true },
  {
    key: "sourceType",
    header: "Source Type",
    sortable: true,
    render: (value) => (
      <span
        style={{
          padding: "4px 8px",
          borderRadius: "4px",
          border: "1px solid var(--border)",
          fontWeight: 500,
          fontSize: "12px",
          backgroundColor: "var(--muted)",
        }}
      >
        {value || "unknown"}
      </span>
    ),
  },
  { key: "status", header: "Status", sortable: true },
  {
    key: "fileSize",
    header: "Size",
    align: "right" as const,
    sortable: true,
    render: (value) => {
      if (!value) return "-";
      const mb = (value / 1024 / 1024).toFixed(2);
      return `${mb} MB`;
    },
  },
  { key: "createdAt", header: "Created At", sortable: true },
];

const filters: TdpSearchFilter[] = [
  {
    key: "sourceType",
    label: "Source Type",
    options: [
      { value: "", label: "All Types", disabled: false },
      { value: "instrument-data", label: "Instrument Data", disabled: false },
      { value: "manual-upload", label: "Manual Upload", disabled: false },
      { value: "pipeline-output", label: "Pipeline Output", disabled: false },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "", label: "All Statuses", disabled: false },
      { value: "processed", label: "Processed", disabled: false },
      { value: "pending", label: "Pending", disabled: false },
      { value: "failed", label: "Failed", disabled: false },
    ],
  },
];

const meta: Meta<typeof TdpSearch> = {
  title: "TetraData Platform/Search/Server",
  component: TdpSearch,
  decorators: [withMockFetch],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Server-side TdpSearch: calls `apiEndpoint` with cookies (or optional `authToken` / `orgSlug` headers). " +
          "Backend uses `tdpSearchManager` from `@tetrascience-npm/tetrascience-react-ui/server`.\n\n" +
          "Mock returns sample data so stories work without a backend.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof TdpSearch>;

export const BasicUsage: Story = {
  args: {
    apiEndpoint: "/api/search",
    columns: [
      { key: "id", header: "ID", width: "120px" },
      { key: "filePath", header: "File Path", sortable: true },
      { key: "sourceType", header: "Source Type", sortable: true },
      { key: "status", header: "Status", sortable: true },
      { key: "fileSize", header: "Size", sortable: true },
      { key: "createdAt", header: "Created", sortable: true },
    ],
    defaultQuery: "sample-data",
    searchPlaceholder: "Search files...",
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1120" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Search input renders", async () => {
      const searchInput = canvas.queryByRole("searchbox") ?? canvas.queryByRole("textbox");
      expect(searchInput).toBeInTheDocument();
    });

    await step("Placeholder text is displayed", async () => {
      expect(canvas.getByPlaceholderText("Search files...")).toBeInTheDocument();
    });

    await step("Search button is present", async () => {
      expect(canvas.getByRole("button", { name: /search/i })).toBeInTheDocument();
    });

    await step("Search icon is visible in the bar", async () => {
      expect(canvas.getByRole("textbox").closest(".tdp-search__search-bar")).toBeTruthy();
    });

    await step("Initial empty state prompts to search", async () => {
      expect(canvas.getByText("Enter a search query and click Search to get started.")).toBeInTheDocument();
    });
  },
};

export const FullFeatured: Story = {
  args: {
    columns,
    filters,
    defaultQuery: "sample",
    defaultSort: { field: "createdAt", order: "desc" },
    pageSize: 15,
    onSearch: () => {},
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1121" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Search input renders", async () => {
      const searchInput = canvas.queryByRole("searchbox") ?? canvas.queryByRole("textbox");
      expect(searchInput).toBeInTheDocument();
    });

    await step("Default placeholder is displayed", async () => {
      expect(canvas.getByPlaceholderText("Enter search term...")).toBeInTheDocument();
    });

    await step("Search button is present", async () => {
      expect(canvas.getByRole("button", { name: /search/i })).toBeInTheDocument();
    });

    await step("Filter labels are displayed", async () => {
      expect(canvas.getByText("Source Type")).toBeInTheDocument();
      expect(canvas.getByText("Status")).toBeInTheDocument();
    });

    await step("Filter comboboxes render", async () => {
      expect(canvas.getAllByRole("combobox").length).toBeGreaterThanOrEqual(2);
    });

    await step("Initial empty state prompts to search", async () => {
      expect(canvas.getByText("Enter a search query and click Search to get started.")).toBeInTheDocument();
    });
  },
};

export const WithFilters: Story = {
  args: {
    columns: [
      { key: "id", header: "ID" },
      { key: "filePath", header: "File Path", sortable: true },
      { key: "sourceType", header: "Source Type", sortable: true },
      { key: "status", header: "Status", sortable: true },
      { key: "fileSize", header: "Size", sortable: true },
      { key: "createdAt", header: "Created", sortable: true },
    ],
    filters,
    defaultQuery: "sample",
    pageSize: 10,
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1122" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Search input renders", async () => {
      const searchInput = canvas.queryByRole("searchbox") ?? canvas.queryByRole("textbox");
      expect(searchInput).toBeInTheDocument();
    });

    await step("Default placeholder is displayed", async () => {
      expect(canvas.getByPlaceholderText("Enter search term...")).toBeInTheDocument();
    });

    await step("Search button is present", async () => {
      expect(canvas.getByRole("button", { name: /search/i })).toBeInTheDocument();
    });

    await step("Filter labels are displayed", async () => {
      expect(canvas.getByText("Source Type")).toBeInTheDocument();
      expect(canvas.getByText("Status")).toBeInTheDocument();
    });

    await step("Filter comboboxes render", async () => {
      expect(canvas.getAllByRole("combobox").length).toBe(2);
    });

    await step("Initial empty state prompts to search", async () => {
      expect(canvas.getByText("Enter a search query and click Search to get started.")).toBeInTheDocument();
    });
  },
};

/** Demonstrates per-column custom renderers: colored status badges, source-type pills, monospace file paths, and human-readable sizes/dates. */
export const CustomRendering: Story = {
  args: {
    columns: [
      {
        key: "id",
        header: "ID",
        width: "100px",
        render: (value) => (
          <code style={{ fontSize: 12, color: "var(--muted-foreground, #6b7280)", letterSpacing: "0.02em" }}>
            {value}
          </code>
        ),
      },
      {
        key: "filePath",
        header: "File Path",
        sortable: true,
        render: (value) => (
          <span
            style={{
              fontFamily: "'Fira Code', 'Source Code Pro', monospace",
              fontSize: 13,
              color: "var(--primary, #1d4ed8)",
              textDecoration: "underline",
              textDecorationColor: "var(--primary, #bfdbfe)",
              textUnderlineOffset: 2,
              cursor: "pointer",
            }}
          >
            {value}
          </span>
        ),
      },
      {
        key: "sourceType",
        header: "Source Type",
        sortable: true,
        render: (value) => {
          const colorMap: Record<string, { bg: string; fg: string; border: string }> = {
            "instrument-data": { bg: "var(--background)", fg: "var(--foreground)", border: "#bfdbfe" },
            "manual-upload": { bg: "var(--background)", fg: "var(--foreground)", border: "#fde68a" },
            "pipeline-output": { bg: "var(--background)", fg: "var(--foreground)", border: "#bbf7d0" },
          };
          const colors = colorMap[value] ?? { bg: "var(--background)", fg: "var(--foreground)", border: "#d1d5db" };
          return (
            <span
              style={{
                display: "inline-block",
                padding: "3px 10px",
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 600,
                backgroundColor: colors.bg,
                color: colors.fg,
                border: `1px solid ${colors.border}`,
                whiteSpace: "nowrap",
              }}
            >
              {(value ?? "unknown").replace(/-/g, " ")}
            </span>
          );
        },
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        render: (value) => {
          const statusMap: Record<string, { bg: string; fg: string; dot: string }> = {
            processed: { bg: "#f0fdf4", fg: "#15803d", dot: "#22c55e" },
            pending: { bg: "#fffbeb", fg: "#b45309", dot: "#f59e0b" },
            failed: { bg: "#fef2f2", fg: "#b91c1c", dot: "#ef4444" },
          };
          const s = statusMap[value] ?? { bg: "#f3f4f6", fg: "#374151", dot: "#9ca3af" };
          return (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 10px",
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 600,
                backgroundColor: s.bg,
                color: s.fg,
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: "50%", backgroundColor: s.dot, flexShrink: 0 }} />
              {value}
            </span>
          );
        },
      },
      {
        key: "fileSize",
        header: "Size",
        align: "right" as const,
        sortable: true,
        render: (value) => {
          if (!value) return <span>—</span>;
          const mb = value / 1024 / 1024;
          const maxMb = 6;
          const pct = Math.min((mb / maxMb) * 100, 100);
          return (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 120 }}>
              <span
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: "var(--muted, #f3f4f6)",
                  overflow: "hidden",
                }}
              >
                <span
                  style={{
                    display: "block",
                    height: "100%",
                    width: `${pct}%`,
                    borderRadius: 3,
                    backgroundColor: pct > 75 ? "#f59e0b" : "var(--primary, #3b82f6)",
                    transition: "width 0.3s ease",
                  }}
                />
              </span>
              <span style={{ fontSize: 12, fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
                {mb.toFixed(1)} MB
              </span>
            </span>
          );
        },
      },
      {
        key: "createdAt",
        header: "Created",
        sortable: true,
        render: (value) => {
          if (!value) return "—";
          const d = new Date(value);
          return (
            <span style={{ fontSize: 13 }}>
              {d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              <span style={{ marginLeft: 6, fontSize: 12 }}>
                {d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </span>
          );
        },
      },
    ] as TdpSearchColumn[],
    defaultQuery: "experiment",
    defaultSort: { field: "createdAt", order: "desc" },
    pageSize: 10,
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1123" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Search input renders", async () => {
      const searchInput = canvas.queryByRole("searchbox") ?? canvas.queryByRole("textbox");
      expect(searchInput).toBeInTheDocument();
    });

    await step("Default placeholder is displayed", async () => {
      expect(canvas.getByPlaceholderText("Enter search term...")).toBeInTheDocument();
    });

    await step("Search button is present", async () => {
      expect(canvas.getByRole("button", { name: /search/i })).toBeInTheDocument();
    });

    await step("Search icon is visible in the bar", async () => {
      expect(canvas.getByRole("textbox").closest(".tdp-search__search-bar")).toBeTruthy();
    });

    await step("Initial empty state prompts to search", async () => {
      expect(canvas.getByText("Enter a search query and click Search to get started.")).toBeInTheDocument();
    });
  },
};

/** Custom search bar via renderSearchBar — TdpSearch manages all state; only the input UI is swapped. */
export const CustomSearchBar: Story = {
  render: (args) => <TdpSearch {...args} renderSearchBar={(props) => <DemoSearchBar {...props} />} />,
  args: {
    columns,
    defaultQuery: "sample",
    pageSize: 10,
  },
  parameters: {
    zephyr: { testCaseId: "SW-T1124" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Custom search input renders", async () => {
      const searchInput = canvas.queryByRole("searchbox") ?? canvas.queryByRole("textbox");
      expect(searchInput).toBeInTheDocument();
    });

    await step("Default placeholder is displayed", async () => {
      expect(canvas.getByPlaceholderText("Enter search term...")).toBeInTheDocument();
    });

    await step("Search button is present", async () => {
      expect(canvas.getByRole("button", { name: /search/i })).toBeInTheDocument();
    });

    await step("Custom magnifier icon is shown", async () => {
      expect(canvas.getByText("🔍")).toBeInTheDocument();
    });

    await step("Initial empty state prompts to search", async () => {
      expect(canvas.getByText("Enter a search query and click Search to get started.")).toBeInTheDocument();
    });
  },
};
