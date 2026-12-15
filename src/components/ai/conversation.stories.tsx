import { MessageSquareIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import {
  Conversation,
  ConversationContent,
  ConversationDownload,
  ConversationEmptyState,
  ConversationScrollButton,
  messagesToMarkdown,
} from "./conversation";
import { Message, MessageContent, MessageResponse } from "./message";
import { StreamStatus } from "./stream-status";

import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UIMessage } from "ai";

const meta: Meta = {
  title: "AI Elements/Conversation/Conversation",
  parameters: {
    layout: "fullscreen",
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj;

const viewportOf = (canvasElement: HTMLElement): HTMLElement => {
  const viewport = canvasElement.querySelector<HTMLElement>('[role="log"] > div');
  if (!viewport) throw new Error("Conversation viewport not found");
  return viewport;
};

const topWithin = (viewport: HTMLElement, element: Element): number =>
  element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const ScrollButtonHarness = () => (
  <div className="flex h-[180px] w-full max-w-2xl flex-col">
    <Conversation>
      <ConversationContent>
        {["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Latest"].map((text) => (
          <Message from="assistant" key={text}>
            <MessageContent>
              <MessageResponse>{`${text} answer`}</MessageResponse>
            </MessageContent>
          </Message>
        ))}
      </ConversationContent>
      <ConversationScrollButton aria-label="Scroll to latest message" />
    </Conversation>
  </div>
);

const PIN_REPLY =
  "Pinning keeps your question in view. The reply streams in below it and the view stays where it is, even when the reply grows past the bottom of the panel. Scroll whenever you like: the stream never takes the scroll position back. Use the arrow button to jump to the end once. ".repeat(
    8,
  );

type PinTurn = { id: number; question: string; note?: string; reply: string };

const PinTurnHarness = () => {
  const [turns, setTurns] = useState<PinTurn[]>([
    { id: 0, question: "What does the conversation do on load?", reply: "It shows the latest turn." },
  ]);
  const [streaming, setStreaming] = useState(false);
  const [sent, setSent] = useState(0);
  const [earlier, setEarlier] = useState(0);

  const send = () => {
    const id = sent + 1;
    setSent(id);
    setStreaming(true);
    setTurns((prev) => [...prev, { id, question: `Question ${id}: how does pinning work?`, reply: "" }]);
    let length = 0;
    const timer = setInterval(() => {
      length += 30;
      setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, reply: PIN_REPLY.slice(0, length) } : turn)));
      if (length >= PIN_REPLY.length) {
        clearInterval(timer);
        setStreaming(false);
      }
    }, 40);
  };

  // Older history arrives above the current turns, as with upward pagination.
  const loadEarlier = () => {
    const id = -(earlier + 1);
    setEarlier(earlier + 1);
    setTurns((prev) => [{ id, question: `Older question ${-id}`, reply: "An older answer." }, ...prev]);
  };

  // A saved question arrives with its tool note and reply, as when a history page loads.
  const loadSaved = () => {
    setTurns((prev) => [
      ...prev,
      { id: 100 + prev.length, question: "A saved question", note: "Searched the docs.", reply: PIN_REPLY },
    ]);
  };

  return (
    <div className="flex h-[420px] w-full max-w-2xl flex-col" data-streaming={streaming}>
      <Conversation>
        <ConversationContent>
          {turns.map((turn) => (
            <div className="flex flex-col gap-8" key={turn.id}>
              <Message data-testid={`question-${turn.id}`} from="user">
                <MessageContent>
                  <MessageResponse>{turn.question}</MessageResponse>
                </MessageContent>
              </Message>
              {turn.note ? (
                <Message from="assistant">
                  <MessageContent>
                    <MessageResponse>{turn.note}</MessageResponse>
                  </MessageContent>
                </Message>
              ) : null}
              <Message from="assistant">
                <MessageContent>
                  <MessageResponse>{turn.reply || "…"}</MessageResponse>
                </MessageContent>
              </Message>
            </div>
          ))}
        </ConversationContent>
        <ConversationScrollButton aria-label="Scroll to latest message" />
      </Conversation>
      <div className="flex gap-2 border-t p-2">
        {(
          [
            ["Send", send],
            ["Load earlier", loadEarlier],
            ["Load saved turn", loadSaved],
          ] as const
        ).map(([label, onClick]) => (
          <button className="rounded border px-3 py-1 text-sm" key={label} onClick={onClick} type="button">
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};

const SCROLL_BUTTON_CODE = `<div className="flex h-[180px] flex-col">
  <Conversation>
    <ConversationContent>
      {messages.map((message) => (
        <Message from={message.role} key={message.id}>
          <MessageContent>
            <MessageResponse>{message.text}</MessageResponse>
          </MessageContent>
        </Message>
      ))}
    </ConversationContent>
    <ConversationScrollButton aria-label="Scroll to latest message" />
  </Conversation>
</div>`;

const PIN_TURN_CODE = `// A user turn is any element with data-from="user"; <Message from="user"> sets it.
// When one appears, Conversation pins it to the top and does not follow the reply.
<div className="flex h-[420px] flex-col">
  <Conversation>
    <ConversationContent>
      {turns.map((turn) => (
        <Fragment key={turn.id}>
          <Message from="user">
            <MessageContent>
              <MessageResponse>{turn.question}</MessageResponse>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>
              <MessageResponse>{turn.reply}</MessageResponse>
            </MessageContent>
          </Message>
        </Fragment>
      ))}
    </ConversationContent>
    <ConversationScrollButton aria-label="Scroll to latest message" />
  </Conversation>
  <PromptInput onSubmit={send}>…</PromptInput>
</div>`;

export const Empty: Story = {
  render: () => (
    <div className="h-svh w-full max-w-2xl mx-auto">
      <Conversation>
        <ConversationContent>
          <ConversationEmptyState
            icon={<MessageSquareIcon className="size-10" />}
            title="Start a conversation"
            description="Ask anything to get started"
          />
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Empty state renders with title and description", async () => {
      await expect(canvas.getByText("Start a conversation")).toBeInTheDocument();
      await expect(canvas.getByText("Ask anything to get started")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4543" },
  },
};

export const WithMessages: Story = {
  render: () => (
    <div className="h-svh w-full max-w-2xl mx-auto">
      <Conversation>
        <ConversationContent>
          <Message from="user">
            <MessageContent>
              <MessageResponse>What are the main principles of SOLID?</MessageResponse>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>
              <MessageResponse>
                {`SOLID is an acronym for five design principles:

1. **S**ingle Responsibility — A class should have one reason to change
2. **O**pen/Closed — Open for extension, closed for modification
3. **L**iskov Substitution — Subtypes must be substitutable for their base types
4. **I**nterface Segregation — Many specific interfaces over one general interface
5. **D**ependency Inversion — Depend on abstractions, not concretions`}
              </MessageResponse>
            </MessageContent>
          </Message>
          <Message from="user">
            <MessageContent>
              <MessageResponse>Can you give me an example of the Single Responsibility Principle?</MessageResponse>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>
              <MessageResponse>
                Sure! A classic example: instead of one `User` class that handles data storage, email sending, and PDF
                generation — split those into `UserRepository`, `EmailService`, and `ReportGenerator`. Each class has
                exactly one job.
              </MessageResponse>
            </MessageContent>
          </Message>
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Conversation messages render", async () => {
      await expect(canvas.getByText(/SOLID is an acronym/)).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4544" },
  },
};

export const ScrollButtonVisible: Story = {
  render: () => <ScrollButtonHarness />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const viewport = viewportOf(canvasElement);

    await step("Mount shows the latest turn", async () => {
      await expect(canvas.getByText("Latest answer")).toBeVisible();
      await expect(viewport.scrollTop).toBeGreaterThan(0);
      await expect(canvas.queryByRole("button", { name: "Scroll to latest message" })).toBeNull();
    });

    await step("Scroll button renders when the end is below the viewport", async () => {
      viewport.scrollTop = 0;
      await expect(await canvas.findByRole("button", { name: "Scroll to latest message" })).toBeInTheDocument();
    });

    await step("Clicking scroll button scrolls to the end", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Scroll to latest message" }));
      await waitFor(() =>
        expect(viewport.scrollTop + viewport.clientHeight).toBeGreaterThanOrEqual(viewport.scrollHeight - 8),
      );
      await waitFor(() => expect(canvas.queryByRole("button", { name: "Scroll to latest message" })).toBeNull());
    });
  },
  parameters: {
    docs: { source: { code: SCROLL_BUTTON_CODE, language: "tsx" } },
    zephyr: { testCaseId: "SW-T4545" },
  },
};

/**
 * Sending pins the new question to the top. The reply streams below it, and the
 * view does not follow: the scroll position only changes when the user scrolls.
 */
export const PinTurnOnSend: Story = {
  name: "Pin Turn On Send",
  render: () => <PinTurnHarness />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const viewport = viewportOf(canvasElement);

    await step("Sending pins the new question to the top", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Send" }));
      const question = await canvas.findByTestId("question-1");
      await waitFor(() => expect(Math.abs(topWithin(viewport, question) - 16)).toBeLessThanOrEqual(2));
      // Let the smooth scroll settle before measuring the pinned position.
      await nextFrame();
      await nextFrame();
    });

    await step("The view does not follow the stream", async () => {
      const pinnedAt = viewport.scrollTop;
      await waitFor(
        () => expect(canvas.getByRole("button", { name: "Scroll to latest message" })).toBeInTheDocument(),
        { timeout: 8000 },
      );
      await expect(Math.abs(viewport.scrollTop - pinnedAt)).toBeLessThanOrEqual(1);
    });

    await step("Older turns loaded above do not move the view to them", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Load earlier" }));
      const older = await canvas.findByTestId("question--1");
      // Long enough for a smooth scroll to the older turn to land, if one started.
      await new Promise((resolve) => setTimeout(resolve, 800));
      await expect(topWithin(viewport, older)).toBeLessThan(0);
    });

    await step("A user scroll during the stream is kept", async () => {
      viewport.scrollTop = 0;
      await nextFrame();
      await nextFrame();
      await expect(viewport.scrollTop).toBe(0);
    });

    await step("A saved question that arrives with several replies shows the end", async () => {
      await waitFor(() => expect(canvasElement.querySelector('[data-streaming="false"]')).not.toBeNull(), {
        timeout: 8000,
      });
      await userEvent.click(canvas.getByRole("button", { name: "Load saved turn" }));
      await waitFor(() =>
        expect(viewport.scrollTop + viewport.clientHeight).toBeGreaterThanOrEqual(viewport.scrollHeight - 8),
      );
      await expect(canvas.queryByRole("button", { name: "Scroll to latest message" })).toBeNull();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T5929" },
    docs: { source: { code: PIN_TURN_CODE, language: "tsx" } },
  },
};

export const StreamingInProgress: Story = {
  name: "Streaming In Progress",
  render: () => {
    const [start] = useState(() => new Date());
    const [tokens, setTokens] = useState(0);
    const [response, setResponse] = useState("");
    const fullResponse =
      "Dependency Inversion means high-level modules should not depend on low-level modules — both should depend on abstractions. For example, instead of a `UserService` importing a concrete `MySQLDatabase`, it depends on a `DatabaseInterface`. You can then swap `MySQLDatabase` for `PostgresDatabase` or a mock without changing `UserService` at all.";

    useEffect(() => {
      let i = 0;
      const id = setInterval(() => {
        if (i >= fullResponse.length) {
          clearInterval(id);
          return;
        }
        i += Math.floor(Math.random() * 6) + 2;
        setResponse(fullResponse.slice(0, i));
        setTokens((t) => t + Math.floor(Math.random() * 15) + 5);
      }, 60);
      return () => clearInterval(id);
    }, []);

    const isStreaming = response.length < fullResponse.length;

    return (
      <div className="h-svh w-full max-w-2xl mx-auto">
        <Conversation>
          <ConversationContent>
            <Message from="user">
              <MessageContent>
                <MessageResponse>Can you explain Dependency Inversion?</MessageResponse>
              </MessageContent>
            </Message>
            <Message from="assistant">
              <MessageContent>
                <MessageResponse>{response || "…"}</MessageResponse>
                <StreamStatus
                  className="mt-2"
                  iconVariant="loader-circle"
                  isStreaming={isStreaming}
                  showIndicator
                  startTime={start}
                  state={isStreaming ? "streaming" : "done"}
                  tokenCount={tokens}
                />
              </MessageContent>
            </Message>
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      </div>
    );
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Streaming status renders with elapsed time", async () => {
      await expect(canvas.getByText(/tokens/i)).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4546" },
  },
};

const sampleMessages: UIMessage[] = [
  {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "Summarise TypeScript generics." }],
  },
  {
    id: "m2",
    role: "assistant",
    parts: [{ type: "text", text: "Generics let you parameterise types for reuse." }],
  },
];

export const WithDownload: Story = {
  render: () => (
    <div className="relative h-svh w-full max-w-2xl mx-auto">
      <Conversation>
        <ConversationContent>
          {sampleMessages.map((m) => (
            <Message from={m.role} key={m.id}>
              <MessageContent>
                <MessageResponse>{m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}</MessageResponse>
              </MessageContent>
            </Message>
          ))}
        </ConversationContent>
        <ConversationDownload aria-label="Download conversation" messages={sampleMessages} />
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Clicking download button triggers handler", async () => {
      const button = canvas.getByRole("button", { name: "Download conversation" });
      const originalCreateURL = URL.createObjectURL;
      const originalRevokeURL = URL.revokeObjectURL;
      URL.createObjectURL = () => "blob:mock";
      URL.revokeObjectURL = () => {};
      await userEvent.click(button);
      URL.createObjectURL = originalCreateURL;
      URL.revokeObjectURL = originalRevokeURL;
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4547" },
  },
};

export const MarkdownSerialisation: Story = {
  render: () => <div>Exercises messagesToMarkdown utility</div>,
  play: async ({ step }) => {
    await step("Default formatter produces role-prefixed markdown", async () => {
      const md = messagesToMarkdown(sampleMessages);
      await expect(md).toContain("**User:**");
      await expect(md).toContain("**Assistant:**");
    });
    await step("Custom formatter is respected", async () => {
      const md = messagesToMarkdown(sampleMessages, (m, i) => `${i}: ${m.role}`);
      await expect(md).toBe("0: user\n\n1: assistant");
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4548" },
  },
};

export const CustomEmptyStateChildren: Story = {
  render: () => (
    <div className="h-svh w-full max-w-2xl mx-auto">
      <Conversation>
        <ConversationContent>
          <ConversationEmptyState>
            <div>Totally custom empty</div>
          </ConversationEmptyState>
        </ConversationContent>
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Custom children replace default empty state", async () => {
      await expect(canvas.getByText("Totally custom empty")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4549" },
  },
};

export const CustomEmptyState: Story = {
  render: () => (
    <div className="h-svh w-full max-w-2xl mx-auto">
      <Conversation>
        <ConversationContent>
          <ConversationEmptyState
            icon={<span className="text-4xl">🤖</span>}
            title="Hello! How can I help?"
            description="I can answer questions, write code, and analyse data."
          />
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Custom empty state renders", async () => {
      await expect(canvas.getByText("Hello! How can I help?")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4550" },
  },
};
