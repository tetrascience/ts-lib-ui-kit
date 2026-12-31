import { CopyIcon, DownloadIcon, SearchIcon, WrapTextIcon } from "lucide-react";
import * as React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./button";
import { Input } from "./input";
import {
  Toolbar,
  ToolbarActions,
  ToolbarMain,
  ToolbarRow,
  ToolbarSummary,
  ToolbarTitle,
  toolbarBodyVars,
  TOOLBAR_ROW_HEIGHT,
} from "./toolbar";

import type { ToolbarProps } from "./toolbar";
import type { Meta, StoryObj } from "@storybook/react-vite";

const LINES = Array.from({ length: 40 }, (_, i) => `sample_${i + 1} = read_well(${i + 1}, wavelength=450)`);

/** A minimal host: a positioned frame, the toolbar, and a scroller that makes room for it. */
function Viewer({ variant = "floating", size = "default", findOpen }: ToolbarProps & { findOpen?: boolean }) {
  const [open, setOpen] = React.useState(findOpen ?? false);
  const [icon, buttonSize] = size === "compact" ? (["size-3", "icon-xs"] as const) : (["size-3.5", "icon-sm"] as const);
  const resolvedSize = size ?? "default";
  return (
    <div className="relative flex h-64 max-w-2xl flex-col overflow-hidden rounded-md border bg-card">
      <Toolbar aria-label="read_plate.py" variant={variant} size={size}>
        <ToolbarMain>
          <ToolbarTitle>read_plate.py</ToolbarTitle>
          <ToolbarSummary>40 lines</ToolbarSummary>
          <ToolbarActions>
            <Button
              aria-label="Find"
              aria-pressed={open}
              size={buttonSize}
              variant="ghost"
              onClick={() => setOpen(!open)}
            >
              <SearchIcon className={icon} />
            </Button>
            <Button aria-label="Wrap lines" size={buttonSize} variant="ghost">
              <WrapTextIcon className={icon} />
            </Button>
            <Button aria-label="Download" size={buttonSize} variant="ghost">
              <DownloadIcon className={icon} />
            </Button>
            <Button aria-label="Copy" size={buttonSize} variant="ghost">
              <CopyIcon className={icon} />
            </Button>
          </ToolbarActions>
        </ToolbarMain>
        <ToolbarRow open={open}>
          <Input aria-label="Find in file" placeholder="Find…" size="xs" className="max-w-64" />
        </ToolbarRow>
      </Toolbar>
      <div
        data-testid="body"
        role="group"
        aria-label="Source"
        tabIndex={0}
        style={toolbarBodyVars({
          variant: variant ?? "floating",
          size: resolvedSize,
          rows: open ? [TOOLBAR_ROW_HEIGHT[resolvedSize]] : [],
        })}
        className="min-h-0 flex-1 overflow-auto scroll-pt-(--toolbar-scroll-pad) pt-(--toolbar-body-pad) font-mono text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {LINES.map((line) => (
          <div key={line} data-line className="px-4">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

const USAGE = `<div className="relative flex h-64 flex-col overflow-hidden rounded-md border bg-card">
  <Toolbar aria-label="read_plate.py" variant="floating">
    <ToolbarMain>
      <ToolbarTitle>read_plate.py</ToolbarTitle>
      <ToolbarSummary>40 lines</ToolbarSummary>
      <ToolbarActions>
        <Button aria-label="Find" size="icon-sm" variant="ghost"><SearchIcon /></Button>
        <Button aria-label="Copy" size="icon-sm" variant="ghost"><CopyIcon /></Button>
      </ToolbarActions>
    </ToolbarMain>
    <ToolbarRow open={findOpen}>…</ToolbarRow>
  </Toolbar>
  <div
    style={toolbarBodyVars({ variant: "floating", rows: findOpen ? [TOOLBAR_ROW_HEIGHT.default] : [] })}
    className="flex-1 overflow-auto pt-(--toolbar-body-pad) scroll-pt-(--toolbar-scroll-pad)"
  >
    …
  </div>
</div>`;

const meta: Meta<typeof Toolbar> = {
  title: "Components/Layout & Structure/Toolbar",
  component: Toolbar,
  parameters: {
    layout: "padded",
    docs: {
      source: { code: USAGE, language: "tsx" },
      description: {
        component:
          "The header shared by the kit's viewers. `floating`, the default, is a glass card over the body; `attached` is a tinted strip above it, for a viewer beside a `CodeBlock`. Where the browser cannot blur, under `prefers-reduced-transparency: reduce` and in forced-colors, the card is opaque `--card`. Left / Right / Home / End move between the controls.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: { control: { type: "inline-radio" }, options: ["floating", "attached"] },
    size: { control: { type: "inline-radio" }, options: ["default", "compact"] },
  },
  args: { variant: "floating", size: "default" },
  render: (args) => <Viewer variant={args.variant} size={args.size} />,
};

export default meta;
type Story = StoryObj<typeof meta>;

function parts(canvasElement: HTMLElement) {
  const toolbar = within(canvasElement).getByRole("toolbar", { name: "read_plate.py" });
  const body = within(canvasElement).getByTestId("body");
  const lines = [...body.querySelectorAll<HTMLElement>("[data-line]")];
  return { toolbar, body, lines };
}

export const Floating: Story = {
  play: async ({ canvasElement, step }) => {
    const { toolbar, body, lines } = parts(canvasElement);
    await step("Is a labelled toolbar, a 36 px glass card 4 px inside its container", async () => {
      expect(toolbar).toHaveAttribute("aria-orientation", "horizontal");
      expect(toolbar).toHaveClass("toolbar-glass", "bg-background/40", "backdrop-blur-sm");
      const bar = toolbar.getBoundingClientRect();
      const frame = body.getBoundingClientRect();
      expect(bar.height).toBe(36);
      expect(bar.top - frame.top).toBe(4);
      expect(bar.left - frame.left).toBe(4);
    });
    await step("Leaves the first line clear, and lands scrolled-to lines below it", async () => {
      expect(lines[0].getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
      body.scrollTop = body.scrollHeight;
      lines[10].scrollIntoView({ block: "start" });
      expect(lines[10].getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
      body.scrollTop = 0;
    });
    await step("Arrow keys, Home and End move between the controls", async () => {
      const button = (name: string) => within(toolbar).getByRole("button", { name });
      button("Find").focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(button("Wrap lines")).toHaveFocus();
      await userEvent.keyboard("{End}");
      expect(button("Copy")).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}");
      expect(button("Find")).toHaveFocus();
      button("Find").blur();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6011" },
  },
};

export const Attached: Story = {
  args: { variant: "attached" },
  play: async ({ canvasElement }) => {
    const { toolbar, body, lines } = parts(canvasElement);
    expect(getComputedStyle(toolbar).position).toBe("static");
    expect(body.getBoundingClientRect().top).toBe(toolbar.getBoundingClientRect().bottom);
    expect(lines[0].getBoundingClientRect().top).toBe(body.getBoundingClientRect().top);
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6012" },
  },
};

export const Compact: Story = {
  args: { size: "compact" },
  play: async ({ canvasElement }) => {
    const { toolbar, lines } = parts(canvasElement);
    expect(toolbar.getBoundingClientRect().height).toBe(28);
    expect(lines[0].getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6013" },
  },
};

/** `ToolbarRow` adds a strip to the same surface. The body's room grows with it. */
export const WithSecondRow: Story = {
  render: (args) => <Viewer variant={args.variant} size={args.size} findOpen />,
  play: async ({ canvasElement, step }) => {
    const { toolbar, lines } = parts(canvasElement);
    const find = within(toolbar).getByRole("button", { name: "Find" });
    const row = toolbar.querySelector('[data-slot="toolbar-row"]');
    await step("Open, it is part of the card and clear of the first line", async () => {
      await waitFor(() => expect(toolbar.getBoundingClientRect().height).toBe(72));
      expect(lines[0].getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.getBoundingClientRect().bottom);
    });
    await step("Closed, it collapses and leaves the tab order", async () => {
      await userEvent.click(find);
      expect(row).toHaveAttribute("inert");
      await waitFor(() => expect(toolbar.getBoundingClientRect().height).toBe(36));
      await userEvent.click(find);
      await waitFor(() => expect(toolbar.getBoundingClientRect().height).toBe(72));
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6014" },
  },
};

/** Lines pass under the glass. */
export const Scrolled: Story = {
  play: async ({ canvasElement }) => {
    const { body } = parts(canvasElement);
    body.scrollTop = 130;
    await waitFor(() => expect(body.scrollTop).toBe(130));
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6015" },
  },
};
