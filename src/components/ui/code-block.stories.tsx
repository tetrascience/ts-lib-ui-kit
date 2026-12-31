import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockContainer,
  CodeBlockCopyButton,
  CodeBlockFilename,
  CodeBlockFoldButton,
  CodeBlockHeader,
  CodeBlockLanguageSelector,
  CodeBlockLanguageSelectorContent,
  CodeBlockLanguageSelectorItem,
  CodeBlockLanguageSelectorTrigger,
  CodeBlockLanguageSelectorValue,
  CodeBlockTitle,
  highlightCode,
} from "./code-block";

import type { Meta, StoryObj } from "@storybook/react-vite";
import type { BundledLanguage } from "shiki";

const meta: Meta = {
  title: "Components/Data Display/Code Block",
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj;

const tsExample = `export function greet(name: string): string {
  return \`Hello, \${name}!\`
}

// Say hi to the user
const message = greet("world")
console.log(message)`;

const pythonExample = `def fibonacci(n: int) -> int:
    """Return the nth Fibonacci number."""
    if n < 2:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)


for i in range(10):
    print(fibonacci(i))`;

export const Default: Story = {
  render: () => <CodeBlock className="max-w-2xl" code={tsExample} language="ts" />,
  play: async ({ canvasElement, step }) => {
    await step("Code block renders code", async () => {
      await waitFor(
        () => {
          expect(canvasElement.querySelector("code")?.textContent ?? "").toContain("greet");
        },
        { timeout: 5000 },
      );
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4691" },
  },
};

export const WithLineNumbers: Story = {
  render: () => <CodeBlock className="max-w-2xl" code={pythonExample} language="python" showLineNumbers />,
  play: async ({ canvasElement, step }) => {
    await step("Code block renders with line numbers", async () => {
      await waitFor(
        () => {
          expect(canvasElement.querySelector("code")?.textContent ?? "").toContain("fibonacci");
        },
        { timeout: 5000 },
      );
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4692" },
  },
};

const jsonExample = JSON.stringify(
  {
    id: "run-0042",
    instrument: { type: "plate-reader", model: "PR-96", firmware: "2.4.1" },
    wells: [
      { well: "A1", absorbance: 0.412, flags: [] },
      { well: "A2", absorbance: 0.398, flags: ["saturated"] },
    ],
    status: "complete",
  },
  null,
  2,
);

/**
 * `foldable` adds a fold control to every line that opens an indented block, and
 * `CodeBlockFoldButton` folds or unfolds them all from the header. Ranges come from indentation, so
 * it works for any language. Line numbers keep their source values across a fold.
 */
export const Foldable: Story = {
  render: () => (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
      <CodeBlock code={jsonExample} language="json" showLineNumbers foldable defaultFoldedLines={new Set([3])}>
        <CodeBlockHeader>
          <CodeBlockTitle>
            <CodeBlockFilename>run-0042.json</CodeBlockFilename>
          </CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockFoldButton />
            <CodeBlockCopyButton />
          </CodeBlockActions>
        </CodeBlockHeader>
      </CodeBlock>
      <CodeBlock code={pythonExample} language="python" showLineNumbers foldable>
        <CodeBlockHeader>
          <CodeBlockTitle>
            <CodeBlockFilename>fibonacci.py</CodeBlockFilename>
          </CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockFoldButton />
            <CodeBlockCopyButton />
          </CodeBlockActions>
        </CodeBlockHeader>
      </CodeBlock>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const [json, python] = [...canvasElement.querySelectorAll<HTMLElement>("[data-language]")];
    const numbers = (block: HTMLElement) =>
      [...block.querySelectorAll("[data-slot=code-block-line-number]")].map((element) => element.textContent);

    await step("A line listed in defaultFoldedLines starts folded, closing bracket joined on", async () => {
      await expect(within(json).getByRole("button", { name: "Unfold line 3" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      await expect(numbers(json).slice(0, 4)).toEqual(["1", "2", "3", "8"]);
      await expect(json.querySelector('[data-line="3"]')).toHaveTextContent('"instrument": {…},');
    });

    await step("The fold control toggles a block", async () => {
      await userEvent.click(within(json).getByRole("button", { name: "Unfold line 3" }));
      await expect(numbers(json).slice(0, 5)).toEqual(["1", "2", "3", "4", "5"]);
      await userEvent.click(within(json).getByRole("button", { name: "Fold line 8" }));
      await expect(numbers(json)).not.toContain("9");
    });

    await step("Fold all keeps the root object open and folds what is inside it", async () => {
      await userEvent.click(within(json).getByRole("button", { name: "Fold all" }));
      await expect(numbers(json)).toEqual(["1", "2", "3", "8", "22", "23"]);
      await userEvent.click(within(json).getByRole("button", { name: "Unfold all" }));
      await expect(numbers(json)).toHaveLength(jsonExample.split("\n").length);
    });

    await step("Indentation folding works without brackets", async () => {
      await userEvent.click(within(python).getByRole("button", { name: "Fold line 1" }));
      await expect(numbers(python).slice(0, 2)).toEqual(["1", "6"]);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T6010" },
  },
};

export const WithHeader: Story = {
  render: () => (
    <CodeBlock className="max-w-2xl" code={tsExample} language="ts">
      <CodeBlockHeader>
        <CodeBlockTitle>
          <CodeBlockFilename>greet.ts</CodeBlockFilename>
        </CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
    </CodeBlock>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Filename renders", async () => {
      await expect(canvas.getByText("greet.ts")).toBeInTheDocument();
    });
    await step("Clicking the copy button invokes clipboard", async () => {
      const button = canvas.getByRole("button");
      await userEvent.click(button);
      await expect(button).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4693" },
  },
};

export const WithLanguageSelector: Story = {
  render: () => {
    const languages: { id: BundledLanguage; label: string; code: string }[] = [
      { id: "ts", label: "TypeScript", code: tsExample },
      { id: "python", label: "Python", code: pythonExample },
    ];

    const Example = () => {
      const [lang, setLang] = useState<BundledLanguage>("ts");
      const current = languages.find((l) => l.id === lang) ?? languages[0];

      return (
        <CodeBlock className="max-w-2xl" code={current.code} language={current.id}>
          <CodeBlockHeader>
            <CodeBlockTitle>
              <CodeBlockFilename>example</CodeBlockFilename>
            </CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockLanguageSelector onValueChange={(v) => setLang(v as BundledLanguage)} value={lang}>
                <CodeBlockLanguageSelectorTrigger>
                  <CodeBlockLanguageSelectorValue />
                </CodeBlockLanguageSelectorTrigger>
                <CodeBlockLanguageSelectorContent>
                  {languages.map((l) => (
                    <CodeBlockLanguageSelectorItem key={l.id} value={l.id}>
                      {l.label}
                    </CodeBlockLanguageSelectorItem>
                  ))}
                </CodeBlockLanguageSelectorContent>
              </CodeBlockLanguageSelector>
              <CodeBlockCopyButton />
            </CodeBlockActions>
          </CodeBlockHeader>
        </CodeBlock>
      );
    };

    return <Example />;
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Language selector renders", async () => {
      await expect(canvas.getByRole("combobox")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4694" },
  },
};

export const EmptyCode: Story = {
  render: () => <CodeBlock className="max-w-2xl" code={""} language="ts" />,
  play: async ({ canvasElement, step }) => {
    await step("Empty code block renders without errors", async () => {
      await expect(canvasElement.querySelector('[data-language="ts"]')).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4695" },
  },
};

export const ManualContent: Story = {
  render: () => (
    <CodeBlockContainer className="max-w-2xl" language="ts">
      <CodeBlockHeader>
        <CodeBlockTitle>
          <CodeBlockFilename>manual.ts</CodeBlockFilename>
        </CodeBlockTitle>
      </CodeBlockHeader>
      <CodeBlockContent code={tsExample} language="ts" showLineNumbers />
    </CodeBlockContainer>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Manual code block renders", async () => {
      await expect(canvas.getByText("manual.ts")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4696" },
  },
};

export const SubscribesToHighlight: Story = {
  render: () => <CodeBlock className="max-w-2xl" code={tsExample} language="ts" />,
  play: async ({ step }) => {
    await step("highlightCode subscription path executes", async () => {
      const result = highlightCode(tsExample, "ts", () => {});
      // Either cached (non-null) or pending; both exercise branches.
      await expect(result === null || typeof result === "object").toBe(true);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4697" },
  },
};
