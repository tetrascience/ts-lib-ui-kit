import { ArrowDownIcon, DownloadIcon } from "lucide-react";
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { UIMessage } from "ai";
import type { ComponentProps, Dispatch, MutableRefObject, SetStateAction } from "react";

import { Button } from "@/components/ui/button";
import { useComposedRefs } from "@/lib/compose-refs";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

/** A turn: `Message` sets `data-from` to its role; a custom bubble can too. */
const TURN_SELECTOR = "[data-from]";
const isUserTurn = (turn: Element) => turn.getAttribute("data-from") === "user";
/** Space kept above a pinned turn, matching ConversationContent's `p-4`. */
const PIN_GAP_PX = 16;
/** How far above the end still counts as "at the end". */
const AT_END_THRESHOLD_PX = 8;

export interface ConversationScrollState {
  /** False while the end of the content is below the viewport. */
  isAtBottom: boolean;
  /** Scroll to the end of the content once. The view does not follow later output. */
  scrollToBottom: () => void;
}

interface ConversationInternalContextValue extends ConversationScrollState {
  setIsAtBottom: Dispatch<SetStateAction<boolean>>;
  scrollToBottomRef: MutableRefObject<() => void>;
}

const ConversationContext = createContext<ConversationInternalContextValue | null>(null);

/** Scroll state of the nearest `Conversation`, for a custom scroll-to-end control. */
export const useConversationScroll = (): ConversationScrollState => {
  const context = useContext(ConversationContext);
  return {
    isAtBottom: context?.isAtBottom ?? true,
    scrollToBottom: context?.scrollToBottom ?? (() => {}),
  };
};

export type ConversationProps = ComponentProps<"div">;

/**
 * Scroll root of a chat log. When the user sends a message, the view scrolls once
 * so that turn sits at the top, then stays put while the reply streams in below it
 * (the "pin the turn, stop following" pattern). On mount it shows the latest turn.
 */
const Conversation = ({ className, ...props }: ConversationProps) => {
  const [isAtBottom, setIsAtBottom] = useState(true);
  const scrollToBottomRef = useRef<() => void>(() => {});
  const scrollToBottom = useCallback(() => scrollToBottomRef.current(), []);
  const value = useMemo(
    () => ({ isAtBottom, scrollToBottom, setIsAtBottom, scrollToBottomRef }),
    [isAtBottom, scrollToBottom],
  );

  return (
    <ConversationContext.Provider value={value}>
      <div className={cn("relative flex-1 overflow-hidden", className)} role="log" {...props} />
    </ConversationContext.Provider>
  );
};

/** React 18 wrapper for {@link Conversation}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ConversationWithRef = withRef("Conversation", Conversation);
export { ConversationWithRef as Conversation };

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const scrollViewportTo = (viewport: HTMLElement, top: number, smooth: boolean): void => {
  if (typeof viewport.scrollTo === "function") {
    viewport.scrollTo({ top, behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
  } else {
    viewport.scrollTop = top;
  }
};

/** Distance from the top of the scrollable area, independent of the scroll position. */
const offsetWithin = (viewport: HTMLElement, edge: number): number =>
  edge - viewport.getBoundingClientRect().top + viewport.scrollTop;

export type ConversationContentProps = ComponentProps<"div"> & {
  /** Classes for the scrolling viewport around the content. */
  scrollClassName?: string;
};

const ConversationContent = ({ className, scrollClassName, children, ref, ...props }: ConversationContentProps) => {
  const context = useContext(ConversationContext);
  const setIsAtBottom = context?.setIsAtBottom;
  const scrollToBottomRef = context?.scrollToBottomRef;
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const composedContentRef = useComposedRefs(contentRef, ref);
  const [isScrollable, setIsScrollable] = useState(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    const spacer = spacerRef.current;
    if (!viewport || !content || !spacer) return;

    const turns = () => [...content.querySelectorAll(TURN_SELECTOR)];
    const seenTurns = new WeakSet<Element>(turns());
    let pinned: Element | null = null;
    let frame = 0;

    const contentEnd = () => offsetWithin(viewport, content.getBoundingClientRect().bottom);
    const pinTarget = (turn: Element) =>
      Math.max(0, offsetWithin(viewport, turn.getBoundingClientRect().top) - PIN_GAP_PX);

    const reportAtBottom = () => {
      setIsAtBottom?.(contentEnd() - (viewport.scrollTop + viewport.clientHeight) <= AT_END_THRESHOLD_PX);
      setIsScrollable(viewport.scrollHeight > viewport.clientHeight + 1);
    };

    // The spacer lets a pinned turn reach the top while its reply is still short.
    // It shrinks as the reply grows, so the total height (and scroll position) holds.
    const sizeSpacer = () => {
      const height = pinned ? Math.max(0, pinTarget(pinned) + viewport.clientHeight - contentEnd()) : 0;
      spacer.style.height = `${height}px`;
    };

    const scrollToEnd = (smooth: boolean) => {
      scrollViewportTo(viewport, Math.max(0, contentEnd() - viewport.clientHeight), smooth);
    };

    const update = () => {
      frame = 0;
      if (pinned && !pinned.isConnected) pinned = null;

      const all = turns();
      const fresh = all.filter((turn) => !seenTurns.has(turn));
      fresh.forEach((turn) => seenTurns.add(turn));
      const freshUser = fresh.filter(isUserTurn);
      const userTurns = all.filter(isUserTurn);
      const addsLastUserTurn = freshUser.length > 0 && freshUser.at(-1) === userTurns.at(-1);
      const sent = freshUser[0];
      // A send appends one user turn as the newest content, with at most one reply
      // turn (a placeholder or the start of the stream) after it. Anything else that
      // adds the last user turn is a history load: show the end. Turns added above
      // it (older history) leave the scroll position alone.
      const isSend =
        addsLastUserTurn &&
        freshUser.length === 1 &&
        fresh.length <= 2 &&
        fresh[0] === sent &&
        all.indexOf(sent) === all.length - fresh.length;

      if (isSend) {
        pinned = sent;
        sizeSpacer();
        scrollViewportTo(viewport, pinTarget(sent), true);
      } else if (addsLastUserTurn) {
        pinned = null;
        sizeSpacer();
        scrollToEnd(false);
      } else {
        sizeSpacer();
      }
      reportAtBottom();
    };

    const schedule = () => {
      if (frame) return;
      frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame(update) : 0;
      if (!frame) update();
    };

    scrollToEnd(false);
    reportAtBottom();
    if (scrollToBottomRef) scrollToBottomRef.current = () => scrollToEnd(true);

    const mutations = new MutationObserver(schedule);
    mutations.observe(content, { childList: true, subtree: true });
    const resizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    resizes?.observe(content);
    resizes?.observe(viewport);
    viewport.addEventListener("scroll", reportAtBottom, { passive: true });

    return () => {
      if (frame && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
      mutations.disconnect();
      resizes?.disconnect();
      viewport.removeEventListener("scroll", reportAtBottom);
      if (scrollToBottomRef) scrollToBottomRef.current = () => {};
    };
  }, [setIsAtBottom, scrollToBottomRef]);

  return (
    <div
      className={cn(
        "size-full overflow-y-auto [scrollbar-gutter:stable_both-edges]",
        // Only a viewport that actually scrolls becomes a tab stop.
        isScrollable &&
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        scrollClassName,
      )}
      data-scrollable={isScrollable || undefined}
      ref={viewportRef}
      tabIndex={isScrollable ? 0 : undefined}
    >
      <div className={cn("flex flex-col gap-8 p-4", className)} ref={composedContentRef} {...props}>
        {children}
      </div>
      <div aria-hidden="true" data-slot="conversation-spacer" ref={spacerRef} />
    </div>
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ConversationContentWithRef = withRef("ConversationContent", ConversationContent);
export { ConversationContentWithRef as ConversationContent };

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
};

const ConversationEmptyState = ({
  className,
  title = "No messages yet",
  description = "Start a conversation to see messages here",
  icon,
  children,
  ...props
}: ConversationEmptyStateProps) => (
  <div
    className={cn("flex size-full flex-col items-center justify-center gap-3 p-8 text-center", className)}
    {...props}
  >
    {children ?? (
      <>
        {icon && <div className="text-muted-foreground">{icon}</div>}
        <div className="space-y-1">
          <h3 className="font-medium text-sm">{title}</h3>
          {description && <p className="text-muted-foreground text-sm">{description}</p>}
        </div>
      </>
    )}
  </div>
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ConversationEmptyStateWithRef = withRef("ConversationEmptyState", ConversationEmptyState);
export { ConversationEmptyStateWithRef as ConversationEmptyState };

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

const ConversationScrollButton = ({ className, ...props }: ConversationScrollButtonProps) => {
  const { isAtBottom, scrollToBottom } = useConversationScroll();

  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  return (
    !isAtBottom && (
      <Button
        className={cn(
          "absolute bottom-4 left-[50%] translate-x-[-50%] rounded-full dark:bg-background dark:hover:bg-accent",
          className,
        )}
        onClick={handleScrollToBottom}
        size="icon"
        type="button"
        variant="outline"
        {...props}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
    )
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ConversationScrollButtonWithRef = withRef("ConversationScrollButton", ConversationScrollButton);
export { ConversationScrollButtonWithRef as ConversationScrollButton };

const getMessageText = (message: UIMessage): string =>
  message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");

export type ConversationDownloadProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  messages: UIMessage[];
  filename?: string;
  formatMessage?: (message: UIMessage, index: number) => string;
};

const defaultFormatMessage = (message: UIMessage): string => {
  const roleLabel = message.role.charAt(0).toUpperCase() + message.role.slice(1);
  return `**${roleLabel}:** ${getMessageText(message)}`;
};

export const messagesToMarkdown = (
  messages: UIMessage[],
  formatMessage: (message: UIMessage, index: number) => string = defaultFormatMessage,
): string => messages.map((msg, i) => formatMessage(msg, i)).join("\n\n");

const ConversationDownload = ({
  messages,
  filename = "conversation.md",
  formatMessage = defaultFormatMessage,
  className,
  children,
  ...props
}: ConversationDownloadProps) => {
  const handleDownload = useCallback(() => {
    const markdown = messagesToMarkdown(messages, formatMessage);
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [messages, filename, formatMessage]);

  return (
    <Button
      className={cn("absolute top-4 right-4 rounded-full dark:bg-background dark:hover:bg-accent", className)}
      onClick={handleDownload}
      size="icon"
      type="button"
      variant="outline"
      {...props}
    >
      {children ?? <DownloadIcon className="size-4" />}
    </Button>
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ConversationDownloadWithRef = withRef("ConversationDownload", ConversationDownload);
export { ConversationDownloadWithRef as ConversationDownload };
