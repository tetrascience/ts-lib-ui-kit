import { CopyIcon, RouteIcon } from "lucide-react";
import * as React from "react";

import { findRanges } from "./json-model";

import type { JsonNode, JsonTree } from "./json-model";

import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------------------------------
 * Labels
 * -----------------------------------------------------------------------------------------------*/

/** Every user-facing string `JsonViewer` renders. Pass a partial object to translate or reword. */
export interface JsonViewerLabels {
  /** Accessible name of the tree of JSON nodes. */
  treeLabel?: string;
  searchPlaceholder?: string;
  searchLabel?: string;
  /** Accessible name of the toolbar. */
  toolbarLabel?: string;
  /** Match counter beside the search field, e.g. `2 of 14`. */
  matchCount?: (current: number, total: number) => string;
  noMatches?: string;
  previousMatch?: string;
  nextMatch?: string;
  viewLabel?: string;
  treeView?: string;
  codeView?: string;
  expandAll?: string;
  collapseAll?: string;
  copyJson?: string;
  copyValue?: string;
  copyPath?: string;
  /** Item count shown beside a collapsed container. */
  itemCount?: (count: number) => string;
  /** Status announced after a copy. */
  copiedJson?: string;
  copiedValue?: string;
  copiedPath?: string;
  /** Status shown when "expand all" stopped early on a large document. */
  expandedToDepth?: (depth: number) => string;
  /** Footer text while no node is selected. */
  noSelection?: string;
  /** Accessible names of the code view's fold controls. */
  foldLine?: (line: number) => string;
  unfoldLine?: (line: number) => string;
}

export const DEFAULT_JSON_VIEWER_LABELS = {
  treeLabel: "JSON document",
  searchPlaceholder: "Search keys and values",
  searchLabel: "Search JSON",
  toolbarLabel: "JSON toolbar",
  matchCount: (current, total) => `${current} of ${total}`,
  noMatches: "No results",
  previousMatch: "Previous match",
  nextMatch: "Next match",
  viewLabel: "View",
  treeView: "Tree",
  codeView: "Code",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  copyJson: "Copy JSON",
  copyValue: "Copy value",
  copyPath: "Copy path",
  itemCount: (count) => (count === 1 ? "1 item" : `${count} items`),
  copiedJson: "JSON copied",
  copiedValue: "Value copied",
  copiedPath: "Path copied",
  expandedToDepth: (depth) => `Large document: expanded to depth ${depth}`,
  noSelection: "Select a node to see its path",
  foldLine: (line) => `Fold line ${line}`,
  unfoldLine: (line) => `Unfold line ${line}`,
} satisfies Required<JsonViewerLabels>;

export type ResolvedJsonViewerLabels = Required<JsonViewerLabels>;

/* -------------------------------------------------------------------------------------------------
 * View context
 *
 * Both views are driven by the same state, owned by `JsonViewer`. A context
 * rather than props keeps the recursive tree rows from re-declaring it.
 * -----------------------------------------------------------------------------------------------*/

export interface JsonViewState {
  tree: JsonTree;
  expandedIds: Set<string>;
  onExpandedChange: (expandedIds: Set<string>) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  query: string;
  matchIds: ReadonlySet<string>;
  activeMatchId: string | null;
  labels: ResolvedJsonViewerLabels;
  onCopyValue: (node: JsonNode) => void;
  onCopyPath: (node: JsonNode) => void;
}

export const JsonViewContext = React.createContext<JsonViewState | null>(null);

export function useJsonView() {
  const context = React.useContext(JsonViewContext);
  if (!context) throw new Error("JSON views must be rendered inside a `JsonViewer`.");
  return context;
}

/* -------------------------------------------------------------------------------------------------
 * Shared styling
 * -----------------------------------------------------------------------------------------------*/

/** One row is one line of code: 13px mono on a 22px rhythm, in both views. */
export const ROW_HEIGHT_CLASS = "h-[22px]";
export const CODE_FONT_CLASS = "font-mono text-[13px] leading-[20px]";

/** The three colours Shiki's GitHub themes give JSON, read from the kit's `--shiki-*` tokens. */
export const TOKEN_CLASS = {
  key: "text-[var(--shiki-constant)]",
  string: "text-[var(--shiki-string)]",
  number: "text-[var(--shiki-constant)]",
  boolean: "text-[var(--shiki-constant)]",
  null: "text-[var(--shiki-constant)]",
  punctuation: "text-[var(--shiki-fg)]",
  object: "text-[var(--shiki-fg)]",
  array: "text-[var(--shiki-fg)]",
} as const;

/** Opaque so overlapping segments never composite into a darker line. */
export const GUIDE_COLOR = "color-mix(in oklch, var(--muted-foreground) 22%, var(--shiki-bg))";

const MATCH_CLASS = "rounded-[3px] bg-selected text-selected-foreground ring-1 ring-selected-border";
const ACTIVE_MATCH_CLASS = "rounded-[3px] bg-primary text-primary-foreground ring-1 ring-primary";

/** Class for a search hit; the active one (the target of next/previous) is filled. */
export function matchClass(active: boolean) {
  return active ? ACTIVE_MATCH_CLASS : MATCH_CLASS;
}

/* -------------------------------------------------------------------------------------------------
 * Pieces
 * -----------------------------------------------------------------------------------------------*/

/** `text` with every occurrence of `query` marked. Plain spans, so the accessible name is unchanged. */
export function HighlightedText({ text, query, active }: { text: string; query: string; active: boolean }) {
  const ranges = findRanges(text, query);
  if (ranges.length === 0) return text;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <span key={start} data-slot="json-viewer-match" data-active={active || undefined} className={matchClass(active)}>
        {text.slice(start, end)}
      </span>,
    );
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

/** The `…` chip standing in for a folded container's contents. */
export function FoldedPlaceholder() {
  return (
    <span
      data-slot="json-viewer-folded"
      aria-hidden="true"
      className="bg-muted text-muted-foreground mx-0.5 inline-flex h-4 items-center rounded-sm px-1 align-middle text-[11px] leading-none"
    >
      …
    </span>
  );
}

/** The muted `3 items` annotation after a folded container. */
export function ItemCount({ node }: { node: JsonNode }) {
  const { labels } = useJsonView();
  return (
    <span data-slot="json-viewer-count" className="ml-2 font-sans text-xs text-[var(--shiki-comment)] italic">
      {labels.itemCount(node.children.length)}
    </span>
  );
}

const ACTION_BUTTON_CLASS = cn(
  "text-muted-foreground flex size-5 items-center justify-center rounded-sm",
  "hover:bg-background hover:text-foreground active:translate-y-px [&_svg]:size-3.5",
);

/**
 * Pointer-only copy affordances at the end of a row. Hidden from assistive
 * tech and out of the tab order on purpose: the row is a `treeitem`, the one
 * tab stop of the widget, and the same actions are reachable from the keyboard
 * through the copy shortcuts and the footer's copy-path button.
 */
export function RowActions({ node, className }: { node: JsonNode; className?: string }) {
  const { labels, onCopyValue, onCopyPath } = useJsonView();
  const run = (action: (node: JsonNode) => void) => (event: React.MouseEvent) => {
    // An unclaimed click would bubble to the row and select or fold it.
    event.stopPropagation();
    action(node);
  };

  return (
    <span data-slot="json-viewer-row-actions" aria-hidden="true" className={cn("flex items-center gap-0.5", className)}>
      <button
        type="button"
        tabIndex={-1}
        title={labels.copyValue}
        className={ACTION_BUTTON_CLASS}
        onClick={run(onCopyValue)}
      >
        <CopyIcon />
      </button>
      <button
        type="button"
        tabIndex={-1}
        title={labels.copyPath}
        className={ACTION_BUTTON_CLASS}
        onClick={run(onCopyPath)}
      >
        <RouteIcon />
      </button>
    </span>
  );
}

/**
 * Copy shortcuts shared by both views: Ctrl/Cmd+C copies the focused node's
 * value, with Shift its path. Returns whether the key press was claimed.
 */
export function handleCopyShortcut(
  event: React.KeyboardEvent,
  node: JsonNode,
  { onCopyValue, onCopyPath }: Pick<JsonViewState, "onCopyValue" | "onCopyPath">,
) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "c") return false;
  // Leave a real text selection to the browser's own copy.
  if (!event.shiftKey && globalThis.getSelection?.()?.toString()) return false;
  event.preventDefault();
  if (event.shiftKey) onCopyPath(node);
  else onCopyValue(node);
  return true;
}
