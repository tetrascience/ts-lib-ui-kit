import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Badge } from "./badge";
import { Button } from "./button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxValue,
  useComboboxAnchor,
} from "./combobox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const frameworks = ["Next.js", "SvelteKit", "Nuxt", "Remix", "Astro"] as const;

// Long enough to overflow the list's max height, so the in-dialog story can test scrolling.
const manyFrameworks = [
  "Next.js",
  "SvelteKit",
  "Nuxt",
  "Remix",
  "Astro",
  "Gatsby",
  "Eleventy",
  "Hugo",
  "Jekyll",
  "RedwoodJS",
  "Blitz",
  "Qwik City",
  "SolidStart",
  "Analog",
  "Fresh",
  "Docusaurus",
  "VitePress",
  "Vike",
] as const;

const groupedFrameworks = [
  { label: "Frontend", items: ["Next.js", "Nuxt", "SvelteKit"] },
  { label: "Full-stack", items: ["Remix", "RedwoodJS"] },
  { label: "Static", items: ["Astro", "Eleventy"] },
] as const;

interface Tool {
  value: string;
  label: string;
  status: "stable" | "beta" | "deprecated";
}

const tools: Tool[] = [
  { value: "vite", label: "Vite", status: "stable" },
  { value: "turbopack", label: "Turbopack", status: "beta" },
  { value: "webpack", label: "Webpack", status: "deprecated" },
  { value: "esbuild", label: "esbuild", status: "stable" },
  { value: "rollup", label: "Rollup", status: "stable" },
];

const statusVariant: Record<Tool["status"], "positive" | "info" | "warning"> = {
  stable: "positive",
  beta: "info",
  deprecated: "warning",
};

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

/** Returns true when running inside the Vitest test runner (not the Storybook UI). */
const isTestRunner = () => typeof import.meta !== "undefined" && !!(import.meta as Record<string, any>).env?.VITEST;

const meta: Meta<typeof ComboboxInput> = {
  title: "Components/Forms & Inputs/Combobox",
  component: ComboboxInput,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    showTrigger: {
      control: { type: "boolean" },
    },
    showClear: {
      control: { type: "boolean" },
    },
    size: {
      control: { type: "select" },
      options: ["xs", "sm", "default", "lg"],
    },
  },
  args: {
    showTrigger: true,
    showClear: false,
  },
};

export default meta;

type Story = StoryObj<typeof ComboboxInput>;

type ComboboxContentProps = ComponentProps<typeof ComboboxContent>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderCombobox(args: Story["args"], contentProps?: Partial<ComboboxContentProps>) {
  return (
    <Combobox items={frameworks}>
      <ComboboxInput {...args} className="w-[240px]" placeholder="Choose a framework" />
      <ComboboxContent {...contentProps}>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

// ---------------------------------------------------------------------------
// Stories
// ---------------------------------------------------------------------------

export const Default: Story = {
  render: (args) => renderCombobox(args),
  parameters: {
    zephyr: { testCaseId: "SW-T1221" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox input and placeholder render", async () => {
      expect(input).toBeInTheDocument();
      expect(canvas.getByPlaceholderText("Choose a framework")).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Opens dropdown on click and shows all items", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      expect(listbox).toBeInTheDocument();

      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(5);
      expect(options.map((o) => o.textContent)).toEqual(["Next.js", "SvelteKit", "Nuxt", "Remix", "Astro"]);
    });

    await step("Selects an item on click", async () => {
      const listbox = canvas.getByRole("listbox");
      const option = within(listbox).getByRole("option", { name: "Remix" });
      await userEvent.click(option);
      expect(input).toHaveValue("Remix");
    });

    await step("Dropdown closes after selection", async () => {
      expect(canvas.queryByRole("listbox")).not.toBeInTheDocument();
    });

    await step("Clicking trigger chevron opens dropdown", async () => {
      const trigger = canvasElement.querySelector('[data-slot="combobox-trigger"]') as HTMLElement;
      expect(trigger).toBeInTheDocument();
      await userEvent.click(trigger);
      const listbox = await canvas.findByRole("listbox");
      expect(listbox).toBeInTheDocument();
    });

    await step("Clicking trigger again closes dropdown", async () => {
      const trigger = canvasElement.querySelector('[data-slot="combobox-trigger"]') as HTMLElement;
      await userEvent.click(trigger);
      expect(canvas.queryByRole("listbox")).not.toBeInTheDocument();
    });

    await step("Backspace on empty input removes last chip", async () => {
      await userEvent.click(input);
      expect(input).toHaveValue("");
      await userEvent.keyboard("{Backspace}");

      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(1);
      expect(chips[0]).toHaveTextContent("Next.js");
    });

    await step("Can still add new items via keyboard", async () => {
      await userEvent.type(input, "Sv");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      await userEvent.keyboard("{Enter}");

      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(2);
    });

    await step("Lowercase query matches capitalized item", async () => {
      await userEvent.type(input, "next");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      expect(options[0]).toHaveTextContent("Next.js");
    });

    await step("Uppercase query also matches", async () => {
      await userEvent.clear(input);
      await userEvent.type(input, "REMIX");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      expect(options[0]).toHaveTextContent("Remix");
    });

    await step("Mixed case matches", async () => {
      await userEvent.clear(input);
      await userEvent.type(input, "aStRo");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      expect(options[0]).toHaveTextContent("Astro");
    });
  },
};

export const WithClearButton: Story = {
  args: {
    showClear: true,
  },
  render: (args) => renderCombobox(args),
  parameters: {
    zephyr: { testCaseId: "SW-T1222" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox renders with placeholder", async () => {
      expect(canvas.getByPlaceholderText("Choose a framework")).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Select an item then clear it", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: "Astro" }));
      expect(input).toHaveValue("Astro");

      const clearButton = canvasElement.querySelector('[data-slot="combobox-clear"]') as HTMLElement;
      await userEvent.click(clearButton);
      expect(input).toHaveValue("");
    });
  },
};

export const WithoutTrigger: Story = {
  args: {
    showTrigger: false,
  },
  render: (args) => renderCombobox(args),
  parameters: {
    zephyr: { testCaseId: "SW-T1223" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox input renders", async () => {
      expect(canvas.getByPlaceholderText("Choose a framework")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
    });

    await step("Dropdown trigger is hidden", async () => {
      expect(canvasElement.querySelector('[data-slot="combobox-trigger"]')).not.toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Still opens on typing", async () => {
      await userEvent.type(input, "Nu");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      expect(options[0]).toHaveTextContent("Nuxt");
    });

    await step("Selects filtered item", async () => {
      const listbox = canvas.getByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: "Nuxt" }));
      expect(input).toHaveValue("Nuxt");
    });
  },
};

export const TopAlignedEnd: Story = {
  render: (args) =>
    renderCombobox(args, {
      align: "end",
      side: "top",
    }),
  parameters: {
    zephyr: { testCaseId: "SW-T1224" },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox renders for top alignment", async () => {
      expect(canvas.getByPlaceholderText("Choose a framework")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Opens dropdown and positioner has side=top", async () => {
      await userEvent.click(input);
      await canvas.findByRole("listbox");
      const positioner = document.querySelector('[data-side="top"]');
      expect(positioner).toBeInTheDocument();
    });

    await step("Cleanup — close dropdown", async () => {
      await userEvent.keyboard("{Escape}");
    });
  },
};

// ---------------------------------------------------------------------------
// New stories
// ---------------------------------------------------------------------------

export const MultipleSelection: Story = {
  render: () => {
    const anchorRef = useComboboxAnchor();
    const [value, setValue] = useState<string[]>([]);

    return (
      <Combobox multiple items={frameworks} value={value} onValueChange={setValue}>
        <ComboboxChips ref={anchorRef} className="w-[280px]">
          <ComboboxValue>
            {(items: string[]) => items.map((item) => <ComboboxChip key={item}>{item}</ComboboxChip>)}
          </ComboboxValue>
          <ComboboxChipsInput placeholder="Select frameworks..." />
        </ComboboxChips>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Chips container and input render", async () => {
      expect(canvas.getByPlaceholderText("Select frameworks...")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
      expect(canvasElement.querySelector('[data-slot="combobox-chips"]')).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Select multiple items", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");

      await userEvent.click(within(listbox).getByRole("option", { name: "Next.js" }));
      await userEvent.click(within(listbox).getByRole("option", { name: "Remix" }));
    });

    await step("Chips appear for selected items", async () => {
      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(2);
      expect(chips[0]).toHaveTextContent("Next.js");
      expect(chips[1]).toHaveTextContent("Remix");
    });

    await step("Remove chip via remove button", async () => {
      const removeButtons = canvasElement.querySelectorAll('[data-slot="combobox-chip-remove"]');
      expect(removeButtons.length).toBeGreaterThan(0);
      await userEvent.click(removeButtons[0] as HTMLElement);

      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(1);
      expect(chips[0]).toHaveTextContent("Remix");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4698" },
  },
};

export const Grouped: Story = {
  render: (args) => (
    <Combobox items={groupedFrameworks}>
      <ComboboxInput {...args} className="w-[240px]" placeholder="Choose a framework" />
      <ComboboxContent>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {groupedFrameworks.map((group, gi) => (
            <ComboboxGroup key={group.label} items={group.items}>
              {gi > 0 && <ComboboxSeparator />}
              <ComboboxLabel>{group.label}</ComboboxLabel>
              <ComboboxCollection>
                {(item) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox with groups renders", async () => {
      expect(canvas.getByPlaceholderText("Choose a framework")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Opens dropdown and shows group labels", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      expect(listbox).toBeInTheDocument();

      const labels = listbox.querySelectorAll('[data-slot="combobox-label"]');
      expect(labels).toHaveLength(3);
      expect(labels[0]).toHaveTextContent("Frontend");
      expect(labels[1]).toHaveTextContent("Full-stack");
      expect(labels[2]).toHaveTextContent("Static");
    });

    await step("Shows separators between groups", async () => {
      const listbox = canvas.getByRole("listbox");
      const separators = listbox.querySelectorAll('[data-slot="combobox-separator"]');
      expect(separators).toHaveLength(2);
    });

    await step("All items across groups are present", async () => {
      const listbox = canvas.getByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(8);
    });

    await step("Select item from a group", async () => {
      const listbox = canvas.getByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: "Eleventy" }));
      expect(input).toHaveValue("Eleventy");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4699" },
  },
};

export const CustomItems: Story = {
  render: (args) => (
    <Combobox
      items={tools}
      itemToStringValue={(item: Tool) => item.value}
      itemToStringLabel={(item: Tool) => item.label}
    >
      <ComboboxInput {...args} className="w-[260px]" placeholder="Pick a build tool" />
      <ComboboxContent>
        <ComboboxEmpty>No tools found.</ComboboxEmpty>
        <ComboboxList>
          {(item: Tool) => (
            <ComboboxItem key={item.value} value={item}>
              <span className="flex-1">{item.label}</span>
              <Badge variant={statusVariant[item.status]} className="ml-auto text-[10px]">
                {item.status}
              </Badge>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox renders with custom items placeholder", async () => {
      expect(canvas.getByPlaceholderText("Pick a build tool")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Opens dropdown with custom rendered items", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(5);
    });

    await step("Items display status badges", async () => {
      const listbox = canvas.getByRole("listbox");
      const badges = listbox.querySelectorAll("[data-slot='badge']");
      expect(badges).toHaveLength(5);
      expect(badges[0]).toHaveTextContent("stable");
      expect(badges[1]).toHaveTextContent("beta");
      expect(badges[2]).toHaveTextContent("deprecated");
    });

    await step("Selecting a custom item populates the input", async () => {
      const listbox = canvas.getByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: /Turbopack/i }));
      expect(input).toHaveValue("Turbopack");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4700" },
  },
};

export const InvalidState: Story = {
  render: (args) => (
    <Combobox items={frameworks}>
      <ComboboxInput {...args} className="w-[240px]" placeholder="Choose a framework" aria-invalid />
      <ComboboxContent>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Input has aria-invalid attribute", async () => {
      expect(input).toHaveAttribute("aria-invalid", "true");
    });

    await step("Input group has invalid styling cue", async () => {
      const inputGroup = canvasElement.querySelector('[data-slot="input-group"]');
      expect(inputGroup).toBeInTheDocument();
      expect(input).toHaveAttribute("aria-invalid", "true");
    });

    if (!isTestRunner()) return;

    await step("Still functions — can open and select", async () => {
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: "SvelteKit" }));
      expect(input).toHaveValue("SvelteKit");
      expect(input).toHaveAttribute("aria-invalid", "true");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4701" },
  },
};

export const Disabled: Story = {
  render: (args) => (
    <Combobox items={frameworks}>
      <ComboboxInput {...args} className="w-[240px]" placeholder="Choose a framework" disabled />
      <ComboboxContent>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Input is disabled", async () => {
      expect(input).toBeDisabled();
    });

    await step("Click does not open dropdown", async () => {
      await userEvent.click(input, { pointerEventsCheck: 0 });
      expect(canvas.queryByRole("listbox")).not.toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4702" },
  },
};

export const AutoHighlight: Story = {
  render: (args) => (
    <Combobox items={frameworks} autoHighlight>
      <ComboboxInput {...args} className="w-[240px]" placeholder="Start typing..." />
      <ComboboxContent>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await step("Combobox with autoHighlight renders", async () => {
      expect(canvas.getByPlaceholderText("Start typing...")).toBeInTheDocument();
      expect(input).toBeInTheDocument();
    });

    if (!isTestRunner()) return;

    await step("Typing opens dropdown with first item highlighted", async () => {
      await userEvent.type(input, "a");
      const listbox = await canvas.findByRole("listbox");
      expect(listbox).toBeInTheDocument();

      const highlighted = listbox.querySelector("[data-highlighted]");
      expect(highlighted).toBeInTheDocument();
    });

    await step("Enter selects the highlighted item", async () => {
      await userEvent.keyboard("{Enter}");
      expect(input).toHaveValue("Astro");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4703" },
  },
};

export const TypeToFilter: Story = {
  render: (args) => renderCombobox(args),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    if (!isTestRunner()) return;

    await step("Type partial text to filter items", async () => {
      await userEvent.type(input, "Sv");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(1);
      expect(options[0]).toHaveTextContent("SvelteKit");
    });

    await step("Clear input to show all items again", async () => {
      await userEvent.clear(input);
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(5);
    });

    await step("Type non-matching text shows empty state", async () => {
      await userEvent.type(input, "zzz");
      const listbox = await canvas.findByRole("listbox");
      const options = within(listbox).queryAllByRole("option");
      expect(options).toHaveLength(0);

      const empty = document.querySelector('[data-slot="combobox-empty"]');
      expect(empty).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4704" },
  },
};

// ---------------------------------------------------------------------------
// Sub-component coverage stories
// ---------------------------------------------------------------------------
// These stories use `defaultOpen` so that portal-rendered components
// (ComboboxList, ComboboxItem, ComboboxEmpty, ComboboxGroup, ComboboxLabel,
// ComboboxCollection, ComboboxSeparator) execute on initial render — ensuring
// V8 coverage even when play functions are skipped.

export const ItemDefault: Story = {
  name: "Item / Default",
  render: () => (
    <Combobox items={frameworks} defaultOpen>
      <ComboboxInput className="w-[240px]" placeholder="Pick one" />
      <ComboboxContent>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ step }) => {
    const body = within(document.body);

    await step("Items render with role=option and data-slot", async () => {
      const listbox = await body.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(5);
      for (const opt of options) {
        expect(opt).toHaveAttribute("data-slot", "combobox-item");
      }
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4705" },
  },
};

export const ItemDisabled: Story = {
  name: "Item / Disabled",
  render: () => (
    <Combobox items={frameworks} defaultOpen>
      <ComboboxInput className="w-[240px]" placeholder="Pick one" />
      <ComboboxContent>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item} disabled={item === "Remix" || item === "Astro"}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvasElement, step }) => {
    const body = within(document.body);
    const canvas = within(canvasElement);

    await step("Disabled items have data-disabled", async () => {
      const listbox = await body.findByRole("listbox");
      const remix = within(listbox).getByRole("option", { name: "Remix" });
      const astro = within(listbox).getByRole("option", { name: "Astro" });
      expect(remix).toHaveAttribute("data-disabled", "");
      expect(astro).toHaveAttribute("data-disabled", "");
    });

    await step("Enabled items do not have data-disabled", async () => {
      const listbox = body.getByRole("listbox");
      const next = within(listbox).getByRole("option", { name: "Next.js" });
      expect(next).not.toHaveAttribute("data-disabled");
    });

    if (!isTestRunner()) return;

    await step("Clicking disabled item does not select", async () => {
      const listbox = body.getByRole("listbox");
      const input = canvas.getByRole("combobox");
      await userEvent.click(within(listbox).getByRole("option", { name: "Remix" }));
      expect(input).not.toHaveValue("Remix");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4706" },
  },
};

export const ListScrollable: Story = {
  name: "List / Scrollable",
  render: () => {
    const manyItems = Array.from({ length: 50 }, (_, i) => `Item ${i + 1}`);
    return (
      <Combobox items={manyItems} defaultOpen>
        <ComboboxInput className="w-[240px]" placeholder="Scroll me" />
        <ComboboxContent>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
  play: async ({ step }) => {
    const body = within(document.body);

    await step("All 50 items render in the list", async () => {
      const listbox = await body.findByRole("listbox");
      const options = within(listbox).getAllByRole("option");
      expect(options).toHaveLength(50);
    });

    await step("List container is scrollable", async () => {
      const list = document.querySelector('[data-slot="combobox-list"]');
      expect(list).toBeInTheDocument();
      expect(list!.scrollHeight).toBeGreaterThan(list!.clientHeight);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4707" },
  },
};

export const GroupWithLabels: Story = {
  name: "Group / Labels and collections",
  render: () => (
    <Combobox items={groupedFrameworks} defaultOpen>
      <ComboboxInput className="w-[240px]" placeholder="Pick" />
      <ComboboxContent>
        <ComboboxList>
          {groupedFrameworks.map((group) => (
            <ComboboxGroup key={group.label} items={group.items}>
              <ComboboxLabel>{group.label}</ComboboxLabel>
              <ComboboxCollection>
                {(item) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ step }) => {
    const body = within(document.body);

    await step("Groups render with data-slot=combobox-group", async () => {
      const listbox = await body.findByRole("listbox");
      const groups = listbox.querySelectorAll('[data-slot="combobox-group"]');
      expect(groups).toHaveLength(3);
    });

    await step("Labels render with correct text", async () => {
      const listbox = body.getByRole("listbox");
      const labels = listbox.querySelectorAll('[data-slot="combobox-label"]');
      expect(labels).toHaveLength(3);
      expect(labels[0]).toHaveTextContent("Frontend");
      expect(labels[1]).toHaveTextContent("Full-stack");
      expect(labels[2]).toHaveTextContent("Static");
    });

    await step("Collections render items within their group", async () => {
      const listbox = body.getByRole("listbox");
      const groups = listbox.querySelectorAll('[data-slot="combobox-group"]');

      const frontendItems = within(groups[0] as HTMLElement).getAllByRole("option");
      expect(frontendItems.map((o) => o.textContent)).toEqual(["Next.js", "Nuxt", "SvelteKit"]);

      const staticItems = within(groups[2] as HTMLElement).getAllByRole("option");
      expect(staticItems.map((o) => o.textContent)).toEqual(["Astro", "Eleventy"]);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4708" },
  },
};

export const SeparatorBetweenGroups: Story = {
  name: "Separator / Between groups",
  render: () => (
    <Combobox items={groupedFrameworks} defaultOpen>
      <ComboboxInput className="w-[240px]" placeholder="Pick" />
      <ComboboxContent>
        <ComboboxList>
          {groupedFrameworks.map((group, gi) => (
            <ComboboxGroup key={group.label} items={group.items}>
              {gi > 0 && <ComboboxSeparator />}
              <ComboboxLabel>{group.label}</ComboboxLabel>
              <ComboboxCollection>
                {(item) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ step }) => {
    const body = within(document.body);

    await step("Separators render between groups", async () => {
      const listbox = await body.findByRole("listbox");
      const separators = listbox.querySelectorAll('[data-slot="combobox-separator"]');
      expect(separators).toHaveLength(2);
    });

    await step("No separator before first group", async () => {
      const listbox = body.getByRole("listbox");
      const groups = listbox.querySelectorAll('[data-slot="combobox-group"]');
      const firstChild = groups[0]?.previousElementSibling;
      const hasSepBefore = firstChild?.getAttribute("data-slot") === "combobox-separator";
      expect(hasSepBefore).toBe(false);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4709" },
  },
};

export const EmptyState: Story = {
  name: "Empty / No match",
  render: () => (
    <Combobox items={[] as string[]} defaultOpen>
      <ComboboxInput className="w-[240px]" placeholder="Type something..." />
      <ComboboxContent>
        <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ step }) => {
    await step("Empty message is visible when no items exist", async () => {
      const empty = document.querySelector('[data-slot="combobox-empty"]');
      expect(empty).toBeInTheDocument();
      expect(empty).toHaveTextContent("No frameworks found.");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4710" },
  },
};

export const ChipDefault: Story = {
  name: "Chip / Default",
  render: () => {
    const anchorRef = useComboboxAnchor();
    const [value, setValue] = useState<string[]>(["Next.js", "Remix"]);

    return (
      <Combobox multiple items={frameworks} value={value} onValueChange={setValue}>
        <ComboboxChips ref={anchorRef} className="w-[280px]">
          <ComboboxValue>
            {(items: string[]) => items.map((item) => <ComboboxChip key={item}>{item}</ComboboxChip>)}
          </ComboboxValue>
          <ComboboxChipsInput placeholder="Select..." />
        </ComboboxChips>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Chips render with data-slot and text", async () => {
      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(2);
      expect(chips[0]).toHaveTextContent("Next.js");
      expect(chips[1]).toHaveTextContent("Remix");
    });

    await step("Each chip has a remove button", async () => {
      const removes = canvasElement.querySelectorAll('[data-slot="combobox-chip-remove"]');
      expect(removes).toHaveLength(2);
    });

    if (!isTestRunner()) return;

    await step("Clicking remove removes the chip", async () => {
      const removes = canvasElement.querySelectorAll('[data-slot="combobox-chip-remove"]');
      await userEvent.click(removes[0] as HTMLElement);

      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(1);
      expect(chips[0]).toHaveTextContent("Remix");
    });

    await step("Adding a new item creates a new chip", async () => {
      const input = canvas.getByRole("combobox");
      await userEvent.click(input);
      const listbox = await canvas.findByRole("listbox");
      await userEvent.click(within(listbox).getByRole("option", { name: "Astro" }));

      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(2);
      expect(chips[1]).toHaveTextContent("Astro");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4711" },
  },
};

export const ChipWithoutRemove: Story = {
  name: "Chip / Without remove button",
  render: () => {
    const anchorRef = useComboboxAnchor();
    const [value, setValue] = useState<string[]>(["Next.js", "Remix"]);

    return (
      <Combobox multiple items={frameworks} value={value} onValueChange={setValue}>
        <ComboboxChips ref={anchorRef} className="w-[280px]">
          <ComboboxValue>
            {(items: string[]) =>
              items.map((item) => (
                <ComboboxChip key={item} showRemove={false}>
                  {item}
                </ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxChipsInput placeholder="Select..." />
        </ComboboxChips>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
  play: async ({ canvasElement, step }) => {
    await step("Chips render without remove buttons", async () => {
      const chips = canvasElement.querySelectorAll('[data-slot="combobox-chip"]');
      expect(chips).toHaveLength(2);

      const removes = canvasElement.querySelectorAll('[data-slot="combobox-chip-remove"]');
      expect(removes).toHaveLength(0);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4712" },
  },
};

export const ExtraSmall: Story = {
  args: {
    size: "xs",
  },
  render: (args) => renderCombobox(args),
  parameters: {
    zephyr: { testCaseId: "SW-T5691" },
  },
  play: async ({ canvasElement, step }) => {
    const group = canvasElement.querySelector('[data-slot="input-group"]') as HTMLElement;

    await step("xs combobox input renders at 24px, matching Button xs", async () => {
      expect(group).toHaveAttribute("data-size", "xs");
      expect(Math.round(group.getBoundingClientRect().height)).toBe(24);
    });
  },
};

export const MultiExtraSmall: Story = {
  render: () => {
    const anchorRef = useComboboxAnchor();
    const [value, setValue] = useState<string[]>(["Next.js", "Nuxt"]);

    return (
      <Combobox multiple items={frameworks} value={value} onValueChange={setValue}>
        <ComboboxChips ref={anchorRef} size="xs" className="w-[280px]">
          <ComboboxValue>
            {(items: string[]) => items.map((item) => <ComboboxChip key={item}>{item}</ComboboxChip>)}
          </ComboboxValue>
          <ComboboxChipsInput placeholder="Select frameworks..." />
        </ComboboxChips>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5692" },
  },
  play: async ({ canvasElement, step }) => {
    const chips = canvasElement.querySelector('[data-slot="combobox-chips"]') as HTMLElement;
    const chip = canvasElement.querySelector('[data-slot="combobox-chip"]') as HTMLElement;

    await step("xs multi-select scales the chip pill to 16px", async () => {
      expect(chips).toHaveAttribute("data-size", "xs");
      expect(chip).not.toBeNull();
      expect(Math.round(chip.getBoundingClientRect().height)).toBe(16);
    });

    await step("multi-select shows the default dropdown chevron (SW-2583)", async () => {
      expect(chips.querySelector('[data-slot="combobox-trigger"]')).not.toBeNull();
    });
  },
};

export const InDialog: Story = {
  render: (args) => {
    const [open, setOpen] = useState(true);
    const [value, setValue] = useState<string | null>(null);

    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline">Open dialog</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pick a framework</DialogTitle>
            <DialogDescription>A combobox inside a modal dialog must still take the mouse.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Combobox items={manyFrameworks} value={value} onValueChange={setValue}>
              <ComboboxInput {...args} className="w-[240px]" placeholder="Choose a framework" />
              <ComboboxContent>
                <ComboboxEmpty>No frameworks found.</ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem key={item} value={item}>
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </DialogBody>
        </DialogContent>
      </Dialog>
    );
  },
  play: async ({ canvasElement, step }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog");
    const input = within(dialog).getByRole("combobox");

    await step("Combobox renders inside the modal dialog", async () => {
      expect(input).toBeInTheDocument();
    });

    await step("Option list takes the mouse while the dialog is open (UXT-284)", async () => {
      await userEvent.click(input);
      const listbox = await body.findByRole("listbox");
      const option = within(listbox).getByRole("option", { name: "Remix" });
      // userEvent dispatches straight to the element, so hit-test the way a real mouse does.
      await waitFor(() => {
        const box = option.getBoundingClientRect();
        const hit = canvasElement.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        expect(hit?.closest('[role="option"]')).toBe(option);
      });
      await userEvent.click(option);
      expect(input).toHaveValue("Remix");
    });

    await step("Selecting an option does not dismiss the dialog", async () => {
      await waitFor(() => expect(body.queryByRole("listbox")).not.toBeInTheDocument());
      // A closing dialog stays in the DOM while it animates out, so check its state.
      expect(body.getByRole("dialog")).toHaveAttribute("data-state", "open");
    });

    await step("Option list takes the mouse wheel while the dialog is open (UXT-447)", async () => {
      await userEvent.clear(input);
      await userEvent.keyboard("{ArrowDown}");
      const listbox = await body.findByRole("listbox");
      expect(listbox.scrollHeight).toBeGreaterThan(listbox.clientHeight);
      // The dialog's scroll lock cancels wheel events outside its content.
      const wheel = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true });
      within(listbox).getAllByRole("option")[0].dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(false);
      await userEvent.click(within(listbox).getByRole("option", { name: "Astro" }));
      await waitFor(() => expect(body.queryByRole("listbox")).not.toBeInTheDocument());
      expect(body.getByRole("dialog")).toHaveAttribute("data-state", "open");
    });

    await step("Escape closes the list, not the dialog (UXT-447)", async () => {
      await userEvent.click(input);
      await userEvent.keyboard("{ArrowDown}");
      await body.findByRole("listbox");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(body.queryByRole("listbox")).not.toBeInTheDocument());
      expect(body.getByRole("dialog")).toHaveAttribute("data-state", "open");
    });
  },
};
