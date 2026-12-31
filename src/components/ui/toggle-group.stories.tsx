import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon, XIcon } from "lucide-react";
import { type ComponentProps, type ReactNode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./button";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof ToggleGroup> = {
  title: "Components/Actions/Toggle Group",
  component: ToggleGroup,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["default", "outline"],
    },
    size: {
      control: { type: "select" },
      options: ["default", "xs", "sm", "lg"],
    },
    orientation: {
      control: { type: "select" },
      options: ["horizontal", "vertical"],
    },
    spacing: {
      control: { type: "number" },
    },
  },
  args: {
    variant: "default",
    size: "default",
    orientation: "horizontal",
    spacing: 0,
  },
};

export default meta;

type Story = StoryObj<typeof ToggleGroup>;

/**
 * The props the stories vary through `args`. `ToggleGroup`'s full props are a union of its
 * single- and multiple-selection shapes, and `renderToggleGroup` always renders a multiple
 * group, so it takes only the props common to both.
 */
type ToggleGroupStyleArgs = Pick<ComponentProps<typeof ToggleGroup>, "variant" | "size" | "orientation" | "spacing">;

function renderToggleGroup(args: ToggleGroupStyleArgs) {
  return (
    <ToggleGroup {...args} defaultValue={["left"]} type="multiple">
      <ToggleGroupItem value="left" aria-label="Align left">
        <AlignLeftIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="center" aria-label="Align center">
        <AlignCenterIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="right" aria-label="Align right">
        <AlignRightIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export const Default: Story = {
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1316" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Toggle group container renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
    });

    await step("Alignment toggle buttons render", async () => {
      expect(canvas.getByRole("button", { name: "Align left" })).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align center" })).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align right" })).toBeInTheDocument();
    });
  },
};

export const Outline: Story = {
  args: {
    variant: "outline",
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1317" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Outline toggle group renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align left" })).toBeInTheDocument();
    });
  },
};

export const ExtraSmall: Story = {
  args: {
    size: "xs",
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T5684" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("xs group items are 24px with 8px end corners (match Button xs)", async () => {
      const first = canvas.getByRole("button", { name: "Align left" });
      expect(Math.round(first.getBoundingClientRect().height)).toBe(24);
      expect(Math.round(parseFloat(getComputedStyle(first).borderTopLeftRadius))).toBe(8);
    });
  },
};

export const Small: Story = {
  args: {
    size: "sm",
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1318" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Small toggle group renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align center" })).toBeInTheDocument();
    });
  },
};

export const Large: Story = {
  args: {
    size: "lg",
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1319" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Large toggle group renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align right" })).toBeInTheDocument();
    });
  },
};

export const Vertical: Story = {
  args: {
    orientation: "vertical",
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1320" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Vertical toggle group renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align left" })).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align right" })).toBeInTheDocument();
    });
  },
};

export const Spaced: Story = {
  args: {
    spacing: 2,
  },
  render: renderToggleGroup,
  parameters: {
    zephyr: { testCaseId: "SW-T1321" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Spaced toggle group renders", async () => {
      expect(canvas.getByRole("group")).toBeInTheDocument();
      expect(canvas.getByRole("button", { name: "Align center" })).toBeInTheDocument();
    });
  },
};

/**
 * SW-2445: labelled multi-select. Label-only items show the dotted-ring→check
 * indicator by default (no `selectedIndicator` prop needed), so even with every
 * option selected the items stay countable — each shows a check and the segments
 * keep their dividers + container outline, so "all selected" never collapses
 * into one solid button.
 */
export const SelectedIndicator: Story = {
  name: "Selected indicator (SW-2445)",
  parameters: {
    zephyr: { testCaseId: "SW-T5647" },
  },
  render: () => (
    <ToggleGroup type="multiple" variant="outline" defaultValue={["samples", "controls", "blanks"]}>
      <ToggleGroupItem value="samples">Samples</ToggleGroupItem>
      <ToggleGroupItem value="controls">Controls</ToggleGroupItem>
      <ToggleGroupItem value="blanks">Blanks</ToggleGroupItem>
    </ToggleGroup>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("all three options are selected", async () => {
      const items = canvas.getAllByRole("button");
      expect(items).toHaveLength(3);
      items.forEach((el) => expect(el).toHaveAttribute("data-state", "on"));
    });

    await step("each selected item shows a check indicator", async () => {
      canvas.getAllByRole("button").forEach((el) => {
        expect(el.querySelector(".lucide-check")).not.toBeNull();
      });
    });

    await step("the segmented items are outlined (per-item borders)", async () => {
      const item = canvas.getAllByRole("button")[0];
      expect(getComputedStyle(item).borderTopWidth).not.toBe("0px");
    });
  },
};

function VariationRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-4">{children}</div>
    </div>
  );
}

/**
 * The ways a ToggleGroup is used: single vs multi select, icon-only vs
 * label-only (which sets the SW-2445 indicator default), the segmented vs
 * spaced layout, the outline variant, and sizes.
 */
export const Variations: Story = {
  parameters: {
    layout: "padded",
    zephyr: { testCaseId: "SW-T5649" },
  },
  render: () => (
    <div className="flex flex-col gap-6">
      <VariationRow label="Single select — icon-only (no ring)">
        <ToggleGroup type="single" defaultValue="center" aria-label="Align">
          <ToggleGroupItem value="left" aria-label="Left">
            <AlignLeftIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Center">
            <AlignCenterIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Right">
            <AlignRightIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Single select — label-only (ring on by default)">
        <ToggleGroup type="single" defaultValue="board">
          <ToggleGroupItem value="board">Board</ToggleGroupItem>
          <ToggleGroupItem value="table">Table</ToggleGroupItem>
          <ToggleGroupItem value="timeline">Timeline</ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Multi select — all selected stays countable">
        <ToggleGroup type="multiple" defaultValue={["samples", "controls", "blanks"]}>
          <ToggleGroupItem value="samples">Samples</ToggleGroupItem>
          <ToggleGroupItem value="controls">Controls</ToggleGroupItem>
          <ToggleGroupItem value="blanks">Blanks</ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Outline variant + spaced (spacing=4)">
        <ToggleGroup type="single" variant="outline" defaultValue="center" aria-label="Align">
          <ToggleGroupItem value="left" aria-label="Left">
            <AlignLeftIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Center">
            <AlignCenterIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Right">
            <AlignRightIcon />
          </ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup type="single" variant="outline" spacing={4} defaultValue="center" aria-label="Align spaced">
          <ToggleGroupItem value="left" aria-label="Left">
            <AlignLeftIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Center">
            <AlignCenterIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Right">
            <AlignRightIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Joined to an adjacent control (consumer border override)">
        <ToggleGroup type="single" variant="outline" size="sm" defaultValue="plate-1">
          <div className="inline-flex items-stretch">
            <ToggleGroupItem
              value="plate-1"
              data-testid="joined-item"
              selectedIndicator="none"
              className="rounded-r-none border-border"
            >
              <span className="truncate">Plate 1</span>
            </ToggleGroupItem>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Remove Plate 1"
              className="-ml-px rounded-l-none focus-visible:z-10"
            >
              <XIcon />
            </Button>
          </div>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Indicator default is content-aware (wrapped label keeps ring, icon drops it)">
        <ToggleGroup type="multiple" defaultValue={["wrapped"]}>
          <ToggleGroupItem value="plain">Plain</ToggleGroupItem>
          <ToggleGroupItem value="wrapped" data-testid="wrapped-label-item">
            <span>Wrapped</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="icon-label" data-testid="icon-label-item">
            <AlignLeftIcon />
            Icon + label
          </ToggleGroupItem>
          <ToggleGroupItem value="forced" data-testid="forced-dot-item" selectedIndicator="dot">
            <AlignRightIcon />
            Forced dot
          </ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>

      <VariationRow label="Sizes — sm / default / lg">
        <ToggleGroup type="single" size="sm" defaultValue="board">
          <ToggleGroupItem value="board">Board</ToggleGroupItem>
          <ToggleGroupItem value="table">Table</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup type="single" size="default" defaultValue="board">
          <ToggleGroupItem value="board">Board</ToggleGroupItem>
          <ToggleGroupItem value="table">Table</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup type="single" size="lg" defaultValue="board">
          <ToggleGroupItem value="board">Board</ToggleGroupItem>
          <ToggleGroupItem value="table">Table</ToggleGroupItem>
        </ToggleGroup>
      </VariationRow>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    await step("all variation groups render", async () => {
      expect(canvasElement.querySelectorAll('[data-slot="toggle-group"]').length).toBeGreaterThanOrEqual(6);
    });

    await step("label-only selected items show a check", async () => {
      expect(canvasElement.querySelector(".lucide-check")).not.toBeNull();
    });

    await step("the selected tint actually resolves to a paint", async () => {
      // Guards the --selected tokens. Tailwind emits NO css for bg-selected /
      // text-selected-foreground when those theme keys are missing, and it does
      // not warn — so without this assertion the selected state silently
      // renders as nothing while every check stays green.
      const items = canvasElement.querySelectorAll<HTMLElement>('[data-slot="toggle-group-item"]');
      const on = [...items].find((el) => el.dataset.state === "on");
      const off = [...items].find((el) => el.dataset.state === "off");
      expect(on).toBeDefined();
      expect(off).toBeDefined();

      const tint = getComputedStyle(on!).backgroundColor;
      expect(tint).not.toBe("");
      expect(tint).not.toBe("rgba(0, 0, 0, 0)");
      expect(tint).not.toBe(getComputedStyle(off!).backgroundColor);
    });

    await step("indicator default follows rendered content, not React children", async () => {
      const indicator = (testId: string) =>
        canvasElement.querySelector<HTMLElement>(`[data-testid="${testId}"] [data-slot="toggle-group-indicator"]`);

      // A label wrapped in a <span> is still label-only: it keeps its ring.
      const wrapped = indicator("wrapped-label-item");
      expect(wrapped).not.toBeNull();
      expect(getComputedStyle(wrapped!).display).not.toBe("none");

      // An item that renders an icon drops the ring (the icon carries the state).
      const iconLabel = indicator("icon-label-item");
      expect(iconLabel).not.toBeNull();
      expect(getComputedStyle(iconLabel!).display).toBe("none");

      // An explicit selectedIndicator="dot" overrides the icon auto-hide.
      const forced = indicator("forced-dot-item");
      expect(forced).not.toBeNull();
      expect(getComputedStyle(forced!).display).not.toBe("none");
    });

    const joined = canvasElement.querySelector<HTMLElement>('[data-testid="joined-item"]')!;
    const remove = within(canvasElement).getByRole("button", { name: "Remove Plate 1" });

    await step("the joined item's selected outline closes over the shared edge", async () => {
      // The button overlaps the item's edge instead of the item dropping it
      // (UXT-298), so the raised selected item paints the seam.
      expect(getComputedStyle(joined).borderRightWidth).toBe("1px");
      const seam = remove.getBoundingClientRect();
      await waitFor(() =>
        expect(
          document.elementFromPoint(seam.x + 0.5, seam.y + seam.height / 2)?.closest('[data-testid="joined-item"]'),
        ).toBe(joined),
      );
    });

    await step("a consumer's className still wins over the item border", async () => {
      // The segmented border must stay at plain-utility specificity, or a
      // group-scoped selector beats the consumer's `border-border` and the
      // item's resting outline no longer matches the control it joins.
      await userEvent.click(joined); // deselect, then blur: resting is neither selected nor focused
      joined.blur();
      await waitFor(() =>
        expect(getComputedStyle(joined).borderTopColor).toBe(getComputedStyle(remove).borderTopColor),
      );
      await userEvent.click(joined); // leave the story showing its selected join
      joined.blur();
    });
  },
};

/** Which item paints the 1px seam where `item` meets the item before it. */
function seamOwner(item: HTMLElement, vertical: boolean) {
  const r = item.getBoundingClientRect();
  const x = vertical ? r.x + r.width / 2 : r.x + 0.5;
  const y = vertical ? r.y + 0.5 : r.y + r.height / 2;
  return document.elementFromPoint(x, y)?.closest('[data-slot="toggle-group-item"]');
}

/**
 * UXT-298: focus is shown by the border colour alone, so a segmented item that
 * dropped its shared edge was outlined on three sides. Items now overlap that
 * edge instead, and stacking decides which item paints it.
 */
export const KeyboardFocus: Story = {
  args: { variant: "outline" },
  render: (args) => (
    <div className="flex items-start gap-8">
      <div data-testid="horizontal">{renderToggleGroup(args)}</div>
      <div data-testid="vertical">{renderToggleGroup({ ...args, orientation: "vertical" })}</div>
    </div>
  ),
  parameters: {
    docs: { source: { type: "dynamic" } },
    zephyr: { testCaseId: "SW-T5914" },
  },
  play: async ({ canvasElement, step }) => {
    const items = (testId: string) => [
      ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="${testId}"] [data-slot="toggle-group-item"]`),
    ];

    await step("every segmented item keeps all four edges", async () => {
      for (const testId of ["horizontal", "vertical"]) {
        for (const item of items(testId)) {
          const s = getComputedStyle(item);
          const widths = [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth];
          await expect(widths, `${testId} item "${item.getAttribute("aria-label")}"`).not.toContain("0px");
        }
      }
    });

    const [left, center] = items("horizontal");

    await step("a focused item paints its shared edge over a selected neighbour", async () => {
      await userEvent.click(canvasElement); // reset, then reach the group by keyboard
      await userEvent.tab();
      await userEvent.keyboard("{ArrowRight}");
      await expect(center).toHaveFocus();
      await expect(center.matches(":focus-visible")).toBe(true);
      await expect(left).toHaveAttribute("data-state", "on");
      // transition-all animates z-index, so wait for the stacking to settle.
      await waitFor(() => expect(seamOwner(center, false)).toBe(center));
    });

    await step("a focused and selected item still wins over a selected neighbour", async () => {
      // Without the not-focus-visible guard, data-[state=on] overrides
      // focus-visible:z-10 and the later neighbour paints over the focus ring.
      await userEvent.keyboard(" "); // select center too
      await userEvent.keyboard("{ArrowLeft}");
      await expect(left).toHaveFocus();
      await expect(center).toHaveAttribute("data-state", "on");
      await waitFor(() => expect(seamOwner(center, false)).toBe(left));
    });
  },
};
