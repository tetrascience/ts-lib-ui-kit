import { expect, userEvent, waitFor, within } from "storybook/test";

import { JsonViewer } from "./JsonViewer";
import { activityLogEvent, buildLargeDocument } from "./JsonViewer.fixtures";

import type { Meta, StoryObj } from "@storybook/react-vite";

const largeDocument = buildLargeDocument();

const meta: Meta<typeof JsonViewer> = {
  title: "Components/Data Display/JsonViewer",
  component: JsonViewer,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: [
          "**Proof of concept (UXT-52).** A read-only JSON viewer with folding, search, copy-value and copy-path, in two renderings that share one state:",
          "",
          "- **Tree** (option B) skins the kit's `Tree` as code and colours it with the `--shiki-*` tokens. It inherits the WAI-ARIA tree keyboard model and renders only what is expanded.",
          "- **Code** (option A) is the pretty-printed source tokenized by Shiki, with line numbers and line folding. It owns its own keyboard model.",
          "",
          "Keyboard: arrow keys move and fold, `Enter` selects, `Ctrl/Cmd+C` copies the focused value and `Ctrl/Cmd+Shift+C` its path.",
        ].join("\n"),
      },
    },
  },
  tags: ["autodocs"],
  args: {
    value: activityLogEvent,
    className: "h-[30rem] max-w-3xl",
  },
};

export default meta;

type Story = StoryObj<typeof JsonViewer>;

/** Option B: the `Tree` primitive skinned as code. */
export const TreeView: Story = {
  args: { defaultView: "tree" },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Renders the document as an ARIA tree", async () => {
      await expect(canvas.getByRole("tree", { name: "JSON document" })).toBeInTheDocument();
      await expect(canvas.getByRole("treeitem", { name: /^category/ })).toBeInTheDocument();
    });

    await step("A collapsed container shows its item count and opens on click", async () => {
      const tracking = canvas.getByRole("treeitem", { name: /^tracking/ });
      await expect(tracking).toHaveAttribute("aria-expanded", "false");
      await expect(within(tracking).getByText("4 items")).toBeInTheDocument();
      await userEvent.click(within(tracking).getByText("tracking"));
      await expect(tracking).toHaveAttribute("aria-expanded", "true");
      await expect(canvas.getByRole("treeitem", { name: /^ipaddress/ })).toBeInTheDocument();
    });

    await step("Selecting a node shows its path in the footer", async () => {
      await userEvent.click(canvas.getByText("ipaddress"));
      await expect(canvasElement.querySelector("[data-slot=json-viewer-path]")).toHaveTextContent(
        "$.source.tracking.ipaddress",
      );
    });
  },
};

/** Option A: Shiki-highlighted source with line numbers and line folding. */
export const CodeView: Story = {
  args: { defaultView: "code" },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const lineOf = (name: RegExp) => canvas.getByRole("treeitem", { name });

    await step("Renders numbered source lines", async () => {
      await expect(canvas.getByRole("tree", { name: "JSON document" })).toBeInTheDocument();
      const numbers = canvasElement.querySelectorAll("[data-slot=json-viewer-line-number]");
      await expect(numbers[0]).toHaveTextContent("1");
    });

    await step("Arrow keys fold and unfold the focused line", async () => {
      const source = lineOf(/^\s*"source"/);
      source.focus();
      await expect(source).toHaveAttribute("aria-expanded", "true");
      await userEvent.keyboard("{ArrowLeft}");
      await expect(source).toHaveAttribute("aria-expanded", "false");
      await expect(within(source).getByText("3 items")).toBeInTheDocument();
      await userEvent.keyboard("{ArrowRight}");
      await expect(source).toHaveAttribute("aria-expanded", "true");
    });

    await step("Folding keeps the original line numbers", async () => {
      const source = lineOf(/^\s*"source"/);
      source.focus();
      await userEvent.keyboard("{ArrowLeft}{ArrowDown}");
      const focused = canvasElement.ownerDocument.activeElement;
      await expect(focused).toHaveAccessibleName(/"id":\s*"a8af58ce/);
      await expect(focused?.querySelector("[data-slot=json-viewer-line-number]")).toHaveTextContent("14");
    });
  },
};

/** Both renderings of the same document, for comparison. */
export const SideBySide: Story = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <div className="grid gap-4 p-4 lg:grid-cols-2">
      <JsonViewer value={activityLogEvent} defaultView="tree" hideViewSwitch className="h-[34rem]" />
      <JsonViewer value={activityLogEvent} defaultView="code" hideViewSwitch className="h-[34rem]" />
    </div>
  ),
};

/** Search opens the ancestors of every match, highlights the hits and steps through them. */
export const Search: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByRole("searchbox", { name: "Search JSON" });

    await step("Typing counts and highlights matches, opening collapsed ancestors", async () => {
      await userEvent.type(search, "user");
      await expect(canvasElement.querySelector("[data-slot=json-viewer-match-count]")).toHaveTextContent("1 of 4");
      // `source.tracking.useragent` is inside a container that starts collapsed.
      await expect(canvas.getByRole("treeitem", { name: /^tracking/ })).toHaveAttribute("aria-expanded", "true");
      await expect(canvasElement.querySelectorAll("[data-slot=json-viewer-match]").length).toBeGreaterThanOrEqual(4);
    });

    await step("Enter moves to the next match and selects it", async () => {
      await userEvent.keyboard("{Enter}");
      await expect(canvasElement.querySelector("[data-slot=json-viewer-match-count]")).toHaveTextContent("2 of 4");
      await expect(canvasElement.querySelector("[data-slot=json-viewer-path]")).toHaveTextContent("$.type");
    });

    await step("The same search carries over to the code view", async () => {
      await userEvent.click(canvas.getByRole("radio", { name: "Code" }));
      await waitFor(() =>
        expect(canvasElement.querySelectorAll("[data-slot=json-viewer-match]").length).toBeGreaterThanOrEqual(4),
      );
    });

    await step("A query with no hits says so", async () => {
      await userEvent.clear(search);
      await userEvent.type(search, "zzz");
      await expect(canvasElement.querySelector("[data-slot=json-viewer-match-count]")).toHaveTextContent("No results");
    });
  },
};

/**
 * 1,500 records, about 20,000 nodes. The tree view splits the array into
 * index-range buckets and renders only what is open; "Expand all" stops at the
 * depth that keeps the row count bounded and says so in the footer.
 */
export const LargeDocument: Story = {
  args: { value: largeDocument, defaultExpandedDepth: 2 },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("A large array is bucketed into index ranges", async () => {
      await expect(canvas.getByRole("treeitem", { name: "[0 … 99]" })).toBeInTheDocument();
      await expect(canvas.getByRole("treeitem", { name: "[1400 … 1499]" })).toBeInTheDocument();
    });

    await step("Expand all is capped and reports the depth it reached", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Expand all" }));
      await expect(canvas.getByRole("status")).toHaveTextContent("Large document: expanded to depth 2");
    });
  },
};
