import { expect, userEvent, waitFor, within } from "storybook/test";

import { emulateReducedMotion, expectNoPerceptibleMotion } from "../../.storybook/reduced-motion";

import { Shimmer } from "./ai/shimmer";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./ui/accordion";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";
import { Progress } from "./ui/progress";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "./ui/sidebar";
import { Skeleton } from "./ui/skeleton";
import { Spinner } from "./ui/spinner";

import type { Meta, StoryObj } from "@storybook/react-vite";

/** The keyframes essential indicators switch to: opacity only, no movement. */
const PULSE = "ts-reduced-motion-pulse";

/**
 * How the kit behaves when the user's system asks for reduced motion
 * (`prefers-reduced-motion: reduce`).
 *
 * Every element the kit renders stops animating: overlays open and close in a
 * single step, accordions and sidebars snap, hover and focus changes apply at
 * once. Motion that carries meaning is replaced rather than removed — a
 * spinner and a skeleton trade rotation and the shimmer sweep for a slow
 * opacity pulse, so "loading" still reads as loading.
 *
 * Turn the setting on in your operating system (or in the browser's rendering
 * dev tools) to see these stories in their reduced state; with it off they
 * animate as usual. The test runner emulates the setting and asserts it.
 */
const meta: Meta = {
  title: "Foundations/Reduced Motion",
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
  beforeEach: async () => {
    await emulateReducedMotion();
  },
};

export default meta;

type Story = StoryObj;

/** An overlay opens and closes without its fade and zoom, and still unmounts on close. */
export const Overlay: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share workspace</DialogTitle>
          <DialogDescription>Opens and closes in one step under reduced motion.</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement, step }) => {
    if (!(await emulateReducedMotion())) return;
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await step("The dialog opens with its enter animation cut to an instant", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Open dialog" }));
      const dialog = await body.findByRole("dialog");
      await expect(getComputedStyle(dialog).animationName).not.toBe("none");
      await expectNoPerceptibleMotion(dialog);

      const overlay = canvasElement.ownerDocument.querySelector('[data-slot="dialog-overlay"]');
      await expect(overlay).toBeInTheDocument();
      if (overlay) await expectNoPerceptibleMotion(overlay);
    });

    await step("Closing still unmounts it: the exit animation ends rather than never running", async () => {
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument());
    });
  },
};

/** Loading indicators keep saying "busy": rotation and the shimmer sweep become an opacity pulse. */
export const LoadingIndicators: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-6">
      <div className="flex items-center gap-3">
        <Spinner />
        <span className="text-sm text-muted-foreground">Loading results</span>
      </div>
      <Skeleton aria-label="Loading card" className="h-16 w-full" role="img" />
      <Progress aria-label="Upload progress" value={60} />
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    if (!(await emulateReducedMotion())) return;
    const canvas = within(canvasElement);

    await step("The spinner pulses instead of rotating", async () => {
      const style = getComputedStyle(canvas.getByRole("status", { name: "Loading" }));
      await expect(style.animationName).toBe(PULSE);
      await expect(style.animationIterationCount).toBe("infinite");
    });

    await step("The skeleton pulses and its shimmer sweep is gone", async () => {
      const skeleton = canvas.getByRole("img", { name: "Loading card" });
      await expect(getComputedStyle(skeleton).animationName).toBe(PULSE);
      await expect(getComputedStyle(skeleton, "::before").display).toBe("none");
    });

    await step("The progress bar moves to its value without easing", async () => {
      const indicator = canvasElement.querySelector('[data-slot="progress-indicator"]');
      await expect(indicator).toBeInTheDocument();
      if (indicator) await expectNoPerceptibleMotion(indicator);
    });
  },
};

/** An accordion panel snaps open and shut. */
export const Disclosure: Story = {
  render: () => (
    <Accordion className="max-w-sm" collapsible type="single">
      <AccordionItem value="method">
        <AccordionTrigger>Method</AccordionTrigger>
        <AccordionContent>Reverse-phase gradient, 0.4 mL/min.</AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
  play: async ({ canvasElement, step }) => {
    if (!(await emulateReducedMotion())) return;
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Method" });

    await step("The panel opens with its height animation cut to an instant", async () => {
      await userEvent.click(trigger);
      const panel = await waitFor(() => {
        const element = canvasElement.querySelector('[data-slot="accordion-content"]');
        if (!element) throw new Error("The accordion panel has not mounted yet");
        return element;
      });
      await expect(getComputedStyle(panel).animationName).not.toBe("none");
      await expectNoPerceptibleMotion(panel);
      await expect(canvas.getByText("Reverse-phase gradient, 0.4 mL/min.")).toBeVisible();
    });

    await step("It closes again", async () => {
      await userEvent.click(trigger);
      await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
      await waitFor(() => expect(canvas.queryByText("Reverse-phase gradient, 0.4 mL/min.")).not.toBeInTheDocument());
    });
  },
};

/** The sidebar collapses in one step instead of sliding. */
export const SidebarCollapse: Story = {
  parameters: {
    layout: "fullscreen",
  },
  render: () => (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton>Pipelines</SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton>Files</SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <div className="flex items-center gap-2 p-4">
          <SidebarTrigger />
          <span className="text-sm text-muted-foreground">Toggle the sidebar</span>
        </div>
      </SidebarInset>
    </SidebarProvider>
  ),
  play: async ({ canvasElement, step }) => {
    if (!(await emulateReducedMotion())) return;
    const canvas = within(canvasElement);
    const gap = canvasElement.querySelector('[data-slot="sidebar-gap"]');
    const container = canvasElement.querySelector('[data-slot="sidebar-container"]');
    if (!gap || !container) throw new Error("Sidebar did not render its gap and container");

    await step("The width transitions are cut to an instant", async () => {
      await expect(getComputedStyle(gap).transitionProperty).toBe("width");
      await expectNoPerceptibleMotion(gap);
      await expectNoPerceptibleMotion(container);
      await expectNoPerceptibleMotion(canvas.getByRole("button", { name: "Pipelines" }));
    });

    await step("Collapsing lands on the final width at once", async () => {
      const expanded = gap.getBoundingClientRect().width;
      await userEvent.click(canvas.getByRole("button", { name: "Toggle Sidebar" }));
      // Two frames: one for React to commit, one for layout. A 200ms slide
      // would still be near the expanded width here.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const collapsed = gap.getBoundingClientRect().width;
      await expect(collapsed).toBeLessThan(expanded / 2);
      await expect(gap.getBoundingClientRect().width).toBe(collapsed);
    });
  },
};

/** Motion driven from JavaScript, which a stylesheet cannot reach: the text shimmer holds still. */
export const ScriptedMotion: Story = {
  render: () => <Shimmer>Thinking through the analysis</Shimmer>,
  play: async ({ canvasElement, step }) => {
    if (!(await emulateReducedMotion())) return;
    const text = within(canvasElement).getByText("Thinking through the analysis");

    await step("The highlight is parked and does not sweep", async () => {
      const position = () => getComputedStyle(text).backgroundPositionX;
      await waitFor(() => expect(position()).toContain("100%"));
      const before = position();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await expect(position()).toBe(before);
    });
  },
};
