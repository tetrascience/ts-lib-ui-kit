import { expect, fn, screen, userEvent, within } from "storybook/test";
import { css } from "storybook/theming";

import {
  Attachment,
  AttachmentEmpty,
  AttachmentHoverCard,
  AttachmentHoverCardContent,
  AttachmentHoverCardTrigger,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
} from "./attachments";

import type { AttachmentData } from "./attachments";
import type { Meta, StoryObj } from "@storybook/react-vite";

const mockImageFile: AttachmentData = {
  type: "file",
  id: "img-1",
  filename: "screenshot.png",
  mediaType: "image/png",
  url: "./sample_image2.png",
};

const mockDocFile: AttachmentData = {
  type: "file",
  id: "doc-1",
  filename: "report.pdf",
  mediaType: "application/pdf",
  url: "https://example.test/report.pdf",
};

const mockAudioFile: AttachmentData = {
  type: "file",
  id: "audio-1",
  filename: "recording.mp3",
  mediaType: "audio/mpeg",
  url: "https://example.test/recording.mp3",
};

const mockVideoFile: AttachmentData = {
  type: "file",
  id: "video-1",
  filename: "clip.mp4",
  mediaType: "video/mp4",
  url: "./sample-video.mp4",
};

const mockImageWithoutName: AttachmentData = {
  type: "file",
  id: "img-2",
  mediaType: "image/png",
  url: "./sample_image2.png",
};

const mockUnknownFile: AttachmentData = {
  type: "file",
  id: "unknown-1",
  mediaType: "font/woff2",
  url: "https://example.test/typeface.woff2",
};

const mockSource: AttachmentData = {
  type: "source-document",
  id: "src-1",
  sourceId: "ai-research-paper",
  title: "AI Research Paper",
  filename: "ai-research.pdf",
  mediaType: "application/pdf",
};

/** Spy callbacks individual stories pass through `args` so they show in the Actions panel. */
interface StoryArgs {
  onRemove?: () => void;
}

const meta: Meta<StoryArgs> = {
  title: "AI Elements/Input/Attachments",
  parameters: {
    layout: "padded",
    backgrounds: {
      default: "light",
      values: [
        { name: "light", value: "#F8F8F8" },
        { name: "dark", value: "#333333" },
        { name: "brand", value: "#0070f3" }, // Your custom color
      ],
    },
    css: css`body {
        background-color: blue);
      }
    `,
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<StoryArgs>;

export const Grid: Story = {
  render: () => (
    <Attachments variant="grid">
      <Attachment data={mockImageFile} onRemove={() => {}}>
        <AttachmentPreview />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockDocFile} onRemove={() => {}}>
        <AttachmentPreview />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockAudioFile} onRemove={() => {}}>
        <AttachmentPreview />
        <AttachmentRemove />
      </Attachment>
    </Attachments>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Grid attachments render", async () => {
      const removeButtons = canvas.getAllByRole("button", { name: /remove/i });
      await expect(removeButtons.length).toBeGreaterThan(0);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4508" },
  },
};

export const Inline: Story = {
  render: () => (
    <Attachments variant="inline">
      <Attachment data={mockImageFile}>
        <AttachmentPreview />
        <AttachmentInfo />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockDocFile}>
        <AttachmentPreview />
        <AttachmentInfo />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockSource}>
        <AttachmentPreview />
        <AttachmentInfo />
      </Attachment>
    </Attachments>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Inline attachments render with filenames", async () => {
      await expect(canvas.getByText("screenshot.png")).toBeInTheDocument();
      await expect(canvas.getByText("report.pdf")).toBeInTheDocument();
      await expect(canvas.getByText("AI Research Paper")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4509" },
  },
};

export const List: Story = {
  render: () => (
    <Attachments variant="list">
      <Attachment data={mockImageFile}>
        <AttachmentPreview />
        <AttachmentInfo showMediaType />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockDocFile}>
        <AttachmentPreview />
        <AttachmentInfo showMediaType />
        <AttachmentRemove />
      </Attachment>
      <Attachment data={mockAudioFile}>
        <AttachmentPreview />
        <AttachmentInfo showMediaType />
        <AttachmentRemove />
      </Attachment>
    </Attachments>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("List attachments render with media types", async () => {
      await expect(canvas.getByText("image/png")).toBeInTheDocument();
      await expect(canvas.getByText("application/pdf")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4510" },
  },
};

export const WithHoverCard: Story = {
  render: () => (
    <Attachments variant="inline">
      <AttachmentHoverCard>
        <AttachmentHoverCardTrigger asChild>
          <Attachment data={mockImageFile}>
            <AttachmentPreview />
            <AttachmentInfo />
          </Attachment>
        </AttachmentHoverCardTrigger>
        <AttachmentHoverCardContent>
          <img
            alt="screenshot.png"
            className="w-48 rounded object-cover"
            src="https://placehold.co/192x128/e2e8f0/64748b?text=Preview"
          />
        </AttachmentHoverCardContent>
      </AttachmentHoverCard>
    </Attachments>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Attachment with hover card renders", async () => {
      await expect(canvas.getByText("screenshot.png")).toBeInTheDocument();
    });
    await step("Hovering attachment opens preview content", async () => {
      await userEvent.hover(canvas.getByText("screenshot.png"));
      await expect(await screen.findAllByRole("img", { name: "screenshot.png" })).toHaveLength(2);
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4511" },
  },
};

export const MediaFallbacksAndRemove: Story = {
  args: {
    onRemove: fn(),
  },
  render: (args) => (
    <div className="flex flex-col gap-4">
      <Attachments variant="inline">
        <Attachment data={mockImageWithoutName}>
          <AttachmentPreview />
          <AttachmentInfo />
          <AttachmentRemove />
        </Attachment>
        <Attachment data={mockUnknownFile} onRemove={args.onRemove}>
          <AttachmentPreview fallbackIcon={<span>Fallback icon</span>} />
          <AttachmentInfo />
          <AttachmentRemove label="Discard attachment">Discard</AttachmentRemove>
        </Attachment>
      </Attachments>
      <Attachments variant="list">
        <Attachment data={mockVideoFile} onRemove={args.onRemove}>
          <AttachmentPreview data-testid="video-preview" />
          <AttachmentInfo showMediaType />
          <AttachmentRemove />
        </Attachment>
      </Attachments>
    </div>
  ),
  play: async ({ args, canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Image and unknown attachments use fallback labels", async () => {
      await expect(canvas.getByText("Image")).toBeInTheDocument();
      await expect(canvas.getByText("Attachment")).toBeInTheDocument();
      await expect(canvas.getByText("Fallback icon")).toBeInTheDocument();
    });
    await step("Video previews render and inline remove invokes callback", async () => {
      await expect(canvas.getByTestId("video-preview").querySelector("video")).toBeInTheDocument();
      await userEvent.click(canvas.getByRole("button", { name: "Discard attachment" }));
      await expect(args.onRemove).toHaveBeenCalledOnce();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4512" },
  },
};

export const EmptyState: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <AttachmentEmpty />
      <AttachmentEmpty>Nothing selected</AttachmentEmpty>
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Default and custom empty states render", async () => {
      await expect(canvas.getByText("No attachments")).toBeInTheDocument();
      await expect(canvas.getByText("Nothing selected")).toBeInTheDocument();
    });
  },
  parameters: {
    zephyr: { testCaseId: "SW-T4513" },
  },
};
