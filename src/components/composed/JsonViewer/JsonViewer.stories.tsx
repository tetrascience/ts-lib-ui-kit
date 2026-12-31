import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { JsonViewer } from "./JsonViewer";
import { activityLogEvent, buildLargeDocument } from "./JsonViewer.fixtures";

import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@/components/ui/button";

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
  argTypes: {
    toolbar: { control: { type: "inline-radio" }, options: ["floating", "attached"] },
  },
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

    await step("The toolbar floats clear of the first row", async () => {
      const toolbar = canvas.getByRole("toolbar", { name: "JSON toolbar" });
      await expect(toolbar).toHaveAttribute("data-variant", "floating");
      await expect(toolbar.getBoundingClientRect().height).toBe(36);
      const firstRow = canvas.getAllByRole("treeitem")[0];
      await expect(firstRow.getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
    });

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
  parameters: {
    zephyr: { testCaseId: "SW-T5993" },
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
  parameters: {
    zephyr: { testCaseId: "SW-T5996" },
  },
};

/** The document scrolls under the glass in both views, and a match that is stepped to lands below it. */
export const ToolbarFloatingScrolled: Story = {
  args: { value: largeDocument, defaultView: "code", className: "h-80 max-w-3xl" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toolbar = canvas.getByRole("toolbar", { name: "JSON toolbar" });
    const scroller = await waitFor(() => {
      const element = canvasElement.querySelector("[data-slot=code-block-line-number]")?.closest("[tabindex='0']");
      if (!element) throw new Error("code not rendered");
      return element;
    });
    const firstLine = canvasElement.querySelector('[data-line="1"]');
    const lineTop = (line: Element | null) => line?.getBoundingClientRect().top;
    await expect(lineTop(firstLine)).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
    scroller.scrollTop = 400;
    // The last line above the scroller's top edge. A loop rather than `findLast`: the project's
    // `lib` is ES2022.
    const scrollerTop = scroller.getBoundingClientRect().top;
    let line: Element | undefined;
    for (const element of canvasElement.querySelectorAll("[data-line]")) {
      if ((lineTop(element) ?? 0) < scrollerTop) line = element;
    }
    line?.scrollIntoView({ block: "nearest" });
    await expect(line).toBeDefined();
    await expect(lineTop(line ?? null)).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5998" },
  },
};

/** `toolbar="attached"`: a strip above the document, for a viewer beside a `CodeBlock`, so the two headers match. */
export const ToolbarAttached: Story = {
  args: { toolbar: "attached" },
  play: async ({ canvasElement }) => {
    const toolbar = within(canvasElement).getByRole("toolbar", { name: "JSON toolbar" });
    const body = canvasElement.querySelector("[data-slot=json-viewer-body]");
    await expect(getComputedStyle(toolbar).position).toBe("static");
    await expect(body?.getBoundingClientRect().top).toBe(toolbar.getBoundingClientRect().bottom);
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6000" },
  },
};

/** In a narrow panel the view switch drops to icons, expand / collapse all step aside while searching, and the toolbar stays on one line. */
export const NarrowContainer: Story = {
  args: { className: "h-80 w-80" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toolbar = canvas.getByRole("toolbar", { name: "JSON toolbar" });
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search JSON" }), "user");
    await expect(toolbar.getBoundingClientRect().height).toBe(36);
    await expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
    const viewSwitch = canvas.getByRole("radio", { name: "Tree" });
    const next = canvas.getByRole("button", { name: "Next match" });
    await expect(next.getBoundingClientRect().right).toBeLessThanOrEqual(viewSwitch.getBoundingClientRect().left);
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6002" },
  },
};

/** Both renderings of the same document, for comparison. */
export const SideBySide: Story = {
  parameters: {
    zephyr: { testCaseId: "SW-T6003" },
    layout: "fullscreen",
  },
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
  parameters: {
    zephyr: { testCaseId: "SW-T6005" },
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

    await step("Opening a bucket renders just its hundred records", async () => {
      const bucket = canvas.getByRole("treeitem", { name: "[100 … 199]" });
      await userEvent.click(within(bucket).getByText("[100 … 199]"));
      await expect(bucket).toHaveAttribute("aria-expanded", "true");
      await expect(within(bucket).getAllByRole("treeitem")).toHaveLength(100);
    });

    await step("Expand all is capped and reports the depth it reached", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Expand all" }));
      await expect(canvas.getByRole("status")).toHaveTextContent("Large document: expanded to depth 2");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6007" },
  },
};

/** Stands in for the system clipboard, which a test browser does not grant. */
function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  return () => Reflect.deleteProperty(navigator, "clipboard");
}

/**
 * Three ways to copy: the whole document from the toolbar, one node's value or path from the
 * buttons that appear on its row, and the same two from the keyboard (`Ctrl/Cmd+C`, with `Shift`
 * for the path). The footer confirms each copy.
 */
export const CopyActions: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const writeText = fn(async (_text: string) => {});
    const restoreClipboard = stubClipboard(writeText);
    const status = canvas.getByRole("status");
    const row = canvas.getByRole("treeitem", { name: /^org_slug/ });
    const rowAction = (title: string) => {
      const button = row.querySelector<HTMLElement>(`[data-slot=json-viewer-row-actions] [title="${title}"]`);
      if (!button) throw new Error(`No "${title}" action on the row`);
      return button;
    };

    try {
      await step("The toolbar copies the whole document, pretty-printed", async () => {
        await userEvent.click(canvas.getByRole("button", { name: "Copy JSON" }));
        await waitFor(() => expect(status).toHaveTextContent("JSON copied"));
        await expect(writeText).toHaveBeenLastCalledWith(JSON.stringify(activityLogEvent, null, 2));
      });

      await step("A row's actions copy its value and its path without selecting it", async () => {
        await userEvent.click(rowAction("Copy value"));
        await waitFor(() => expect(status).toHaveTextContent("Value copied"));
        await expect(writeText).toHaveBeenLastCalledWith("access-groups-demo");

        await userEvent.click(rowAction("Copy path"));
        await waitFor(() => expect(status).toHaveTextContent("Path copied"));
        await expect(writeText).toHaveBeenLastCalledWith("$.org_slug");
        await expect(row).toHaveAttribute("aria-selected", "false");
      });

      await step("The keyboard copies the focused node: a container as JSON, with Shift its path", async () => {
        const actor = canvas.getByRole("treeitem", { name: /^actor/ });
        actor.focus();
        await userEvent.keyboard("{Control>}c{/Control}");
        await waitFor(() =>
          expect(writeText).toHaveBeenLastCalledWith(JSON.stringify(activityLogEvent.actor, null, 2)),
        );
        await userEvent.keyboard("{Control>}{Shift>}C{/Shift}{/Control}");
        await waitFor(() => expect(writeText).toHaveBeenLastCalledWith("$.actor"));
      });

      await step("The footer copies the selected node's path", async () => {
        await userEvent.click(canvas.getByText("tenant_id"));
        await userEvent.click(canvas.getByRole("button", { name: "Copy path" }));
        await waitFor(() => expect(writeText).toHaveBeenLastCalledWith("$.tenant_id"));
      });

      await step("A refused clipboard write is not announced as a copy", async () => {
        writeText.mockRejectedValueOnce(new Error("denied"));
        // The previous confirmation clears itself after two seconds.
        await waitFor(() => expect(status).toBeEmptyDOMElement(), { timeout: 4000 });
        await userEvent.click(rowAction("Copy value"));
        await waitFor(() => expect(writeText).toHaveBeenCalledTimes(7));
        await expect(status).toBeEmptyDOMElement();
      });
    } finally {
      restoreClipboard();
    }
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6008" },
  },
};

/** A new `value` starts from a clean slate: default expansion, no selection, no search. */
export const ChangingDocument: Story = {
  render: () => {
    const [document, setDocument] = useState<unknown>(activityLogEvent);
    return (
      <div className="flex max-w-3xl flex-col gap-3">
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setDocument({ status: "complete", attempts: 2 })}
        >
          Load next record
        </Button>
        <JsonViewer value={document} className="h-[26rem]" />
      </div>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Search and select in the first document", async () => {
      await userEvent.type(canvas.getByRole("searchbox", { name: "Search JSON" }), "login");
      await userEvent.click(canvas.getByText("org_slug"));
      await expect(canvasElement.querySelector("[data-slot=json-viewer-path]")).toHaveTextContent("$.org_slug");
    });

    await step("Loading another document clears the search and the selection", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Load next record" }));
      await expect(canvas.getByRole("treeitem", { name: /^attempts/ })).toBeInTheDocument();
      await expect(canvas.getByRole("searchbox", { name: "Search JSON" })).toHaveValue("");
      await expect(canvasElement.querySelector("[data-slot=json-viewer-path]")).toBeNull();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6009" },
  },
};
