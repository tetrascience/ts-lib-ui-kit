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
          "- **Code** (option A) is the pretty-printed source in a foldable `CodeBlock`: Shiki highlighting, line numbers and a fold control on every block.",
          "",
          "Tree keyboard: arrow keys move and fold, `Enter` selects, `Ctrl/Cmd+C` copies the focused value and `Ctrl/Cmd+Shift+C` its path. In the code view each fold control is a button.",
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

/** Option A: the pretty-printed source in a foldable `CodeBlock`, with line numbers. */
export const CodeView: Story = {
  args: { defaultView: "code" },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const lineNumbers = () =>
      [...canvasElement.querySelectorAll("[data-slot=code-block-line-number]")].map((element) => element.textContent);

    await step("Renders numbered source lines", async () => {
      await waitFor(() => expect(lineNumbers().slice(0, 3)).toEqual(["1", "2", "3"]));
    });

    await step("A container that starts collapsed is a folded line", async () => {
      await expect(canvas.getByRole("button", { name: "Unfold line 7" })).toHaveAttribute("aria-expanded", "false");
      await expect(lineNumbers()).not.toContain("8");
    });

    await step("Folding hides the block and keeps the original line numbers", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Fold line 4" }));
      await expect(canvas.getByRole("button", { name: "Unfold line 4" })).toHaveAttribute("aria-expanded", "false");
      const numbers = lineNumbers();
      await expect(numbers.slice(3, 5)).toEqual(["4", "14"]);
    });

    await step("Unfolding restores it, and the tree view sees the same state", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Unfold line 4" }));
      await expect(lineNumbers()).toContain("5");
      await userEvent.click(canvas.getByRole("radio", { name: "Tree" }));
      await expect(canvas.getByRole("treeitem", { name: /^source/ })).toHaveAttribute("aria-expanded", "true");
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
        expect(canvasElement.querySelectorAll("[data-slot=code-block-match]").length).toBeGreaterThanOrEqual(4),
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
