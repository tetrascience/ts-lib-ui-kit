import { ChevronRightIcon } from "lucide-react";
import * as React from "react";

import { buildJsonLines, findRanges } from "./json-model";
import {
  CODE_FONT_CLASS,
  FoldedPlaceholder,
  GUIDE_COLOR,
  ItemCount,
  ROW_HEIGHT_CLASS,
  RowActions,
  TOKEN_CLASS,
  handleCopyShortcut,
  matchClass,
  useJsonView,
} from "./shared";

import type { JsonLine, JsonNode } from "./json-model";
import type { ThemedToken } from "shiki";

import { SHIKI_COLOR_REPLACEMENTS } from "@/components/ui/code-block";
import { getCodeBlockHighlighter } from "@/lib/shiki";
import { cn } from "@/lib/utils";

/**
 * Option A: real Shiki output, folded by line.
 *
 * The document is pretty-printed, tokenized once by the kit's shared slim
 * highlighter, and rendered one row per source line. Folding hides the lines
 * between a container's brackets. Because rows are flat, this view owns its
 * keyboard model and ARIA instead of inheriting them from `Tree`.
 */

/** Token lines for `code`, or `null` until the highlighter has loaded and run. */
function useJsonTokens(code: string): ThemedToken[][] | null {
  const [result, setResult] = React.useState<{ code: string; tokens: ThemedToken[][] } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const tokenize = async () => {
      try {
        const { highlighter, lang } = await getCodeBlockHighlighter("json");
        if (cancelled) return;
        const { tokens } = highlighter.codeToTokens(code, {
          colorReplacements: SHIKI_COLOR_REPLACEMENTS,
          lang,
          themes: { dark: "github-dark", light: "github-light" },
        });
        setResult({ code, tokens });
      } catch (error) {
        console.error("Failed to highlight JSON:", error);
      }
    };
    void tokenize();
    return () => {
      cancelled = true;
    };
  }, [code]);

  return result?.code === code ? result.tokens : null;
}

interface Segment {
  key: string;
  text: string;
  style: React.CSSProperties | undefined;
  hit: boolean;
}

/** Splits a line's tokens wherever a search range starts or ends, so a hit can span tokens. */
function toSegments(line: JsonLine, tokens: ThemedToken[] | undefined, ranges: [number, number][]): Segment[] {
  const source: Pick<ThemedToken, "content" | "color" | "htmlStyle">[] = tokens ?? [{ content: line.text }];
  const segments: Segment[] = [];
  let offset = 0;

  for (const token of source) {
    const tokenEnd = offset + token.content.length;
    // With two themes Shiki puts the colours in `htmlStyle` (`color` plus `--shiki-dark`), which the
    // kit's colour replacements have already turned into theme-aware `var(--shiki-*)` references.
    const style =
      (token.htmlStyle as React.CSSProperties | undefined) ?? (token.color ? { color: token.color } : undefined);
    let cursor = offset;
    for (const [start, end] of ranges) {
      if (end <= cursor || start >= tokenEnd) continue;
      const hitStart = Math.max(start, cursor);
      const hitEnd = Math.min(end, tokenEnd);
      if (hitStart > cursor) {
        segments.push({ key: `${cursor}`, text: line.text.slice(cursor, hitStart), style, hit: false });
      }
      segments.push({ key: `${hitStart}`, text: line.text.slice(hitStart, hitEnd), style, hit: true });
      cursor = hitEnd;
    }
    if (cursor < tokenEnd) {
      segments.push({ key: `${cursor}`, text: line.text.slice(cursor, tokenEnd), style, hit: false });
    }
    offset = tokenEnd;
  }
  return segments;
}

function LineTokens({
  line,
  tokens,
  query,
  active,
}: {
  line: JsonLine;
  tokens: ThemedToken[] | undefined;
  query: string;
  active: boolean;
}) {
  const ranges = query ? findRanges(line.text, query) : [];
  return toSegments(line, tokens, ranges).map((segment) =>
    segment.hit ? (
      <span
        key={segment.key}
        data-slot="json-viewer-match"
        data-active={active || undefined}
        className={matchClass(active)}
      >
        {segment.text}
      </span>
    ) : (
      <span key={segment.key} style={segment.style}>
        {segment.text}
      </span>
    ),
  );
}

interface VisibleRow {
  line: JsonLine;
  folded: boolean;
}

const KEY_STEPS: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (index) => index + 1,
  ArrowUp: (index) => index - 1,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

export function JsonCodeView() {
  const view = useJsonView();
  const { tree, expandedIds, onExpandedChange, selectedId, onSelect, query, matchIds, activeMatchId, labels } = view;
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = React.useState<string | null>(null);

  const { lines, code } = React.useMemo(() => buildJsonLines(tree), [tree]);
  const tokens = useJsonTokens(code);

  // Folding is a skip over the source lines: a collapsed opener jumps straight past its closer.
  const rows = React.useMemo(() => {
    const visible: VisibleRow[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const folded = line.kind === "open" && !expandedIds.has(line.node.id);
      visible.push({ line, folded });
      if (folded) index = line.closeIndex;
    }
    return visible;
  }, [lines, expandedIds]);

  const itemIds = React.useMemo(
    () => rows.filter((row) => row.line.kind !== "close").map((row) => row.line.node.id),
    [rows],
  );
  const itemIdSet = React.useMemo(() => new Set(itemIds), [itemIds]);

  // Roving tab stop: the focused row, else the selected one, else the first.
  const visibleSelectedId = selectedId && itemIdSet.has(selectedId) ? selectedId : itemIds[0];
  const tabStopId = focusedId && itemIdSet.has(focusedId) ? focusedId : visibleSelectedId;

  const setExpanded = (id: string, expanded: boolean) => {
    const next = new Set(expandedIds);
    if (expanded) next.add(id);
    else next.delete(id);
    onExpandedChange(next);
  };

  const focusRow = (id: string | null | undefined) => {
    if (!id) return;
    setFocusedId(id);
    containerRef.current?.querySelector<HTMLElement>(`[data-json-node-id="${CSS.escape(id)}"]`)?.focus();
  };

  const activate = (row: VisibleRow) => {
    onSelect(row.line.node.id);
    if (row.line.kind === "open") setExpanded(row.line.node.id, row.folded);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, row: VisibleRow) => {
    const { node } = row.line;
    if (handleCopyShortcut(event, node, view)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const index = itemIds.indexOf(node.id);
    const step = KEY_STEPS[event.key];
    if (step) {
      event.preventDefault();
      focusRow(itemIds[step(index, itemIds.length)]);
      return;
    }

    const expandable = row.line.kind === "open";
    if (event.key === "ArrowRight" && expandable) {
      event.preventDefault();
      if (row.folded) setExpanded(node.id, true);
      else focusRow(itemIds[index + 1]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (expandable && !row.folded) setExpanded(node.id, false);
      else focusRow(node.parentId);
    } else if (event.key === "Enter") {
      event.preventDefault();
      activate(row);
    }
  };

  const numberWidth = `${Math.max(String(lines.length).length, 2) + 1}ch`;

  return (
    <div
      ref={containerRef}
      data-slot="json-viewer-code"
      role="tree"
      aria-label={labels.treeLabel}
      className={cn(CODE_FONT_CLASS, "w-max min-w-full py-1 text-[var(--shiki-fg)]")}
    >
      {rows.map((row) => (
        <CodeRow
          key={row.line.index}
          row={row}
          closeLine={row.folded ? lines[row.line.closeIndex] : undefined}
          tokens={tokens?.[row.line.index]}
          numberWidth={numberWidth}
          query={matchIds.has(row.line.node.id) && row.line.kind !== "close" ? query : ""}
          active={activeMatchId === row.line.node.id}
          selected={selectedId === row.line.node.id}
          tabStop={tabStopId === row.line.node.id}
          setSize={row.line.node.parentId ? (tree.byId.get(row.line.node.parentId)?.children.length ?? 1) : 1}
          onActivate={activate}
          onFocusRow={setFocusedId}
          onRowKeyDown={handleKeyDown}
        />
      ))}
    </div>
  );
}

interface CodeRowProps {
  row: VisibleRow;
  closeLine: JsonLine | undefined;
  tokens: ThemedToken[] | undefined;
  numberWidth: string;
  query: string;
  active: boolean;
  selected: boolean;
  tabStop: boolean;
  setSize: number;
  onActivate: (row: VisibleRow) => void;
  onFocusRow: (id: string) => void;
  onRowKeyDown: (event: React.KeyboardEvent<HTMLDivElement>, row: VisibleRow) => void;
}

function Gutter({ row, numberWidth }: { row: VisibleRow; numberWidth: string }) {
  return (
    // Sticky, and painted with the row's own background, so line numbers and fold arrows stay put
    // while a long line scrolls sideways underneath them.
    <span aria-hidden="true" className="sticky left-0 z-10 flex h-full shrink-0 items-center bg-inherit select-none">
      <span
        data-slot="json-viewer-line-number"
        style={{ width: numberWidth }}
        className="text-muted-foreground/70 pl-2 text-right tabular-nums"
      >
        {row.line.index + 1}
      </span>
      <span className="text-muted-foreground flex w-6 items-center justify-center">
        {row.line.kind === "open" ? (
          <ChevronRightIcon
            data-slot="json-viewer-fold"
            className={cn("size-3.5 transition-transform motion-reduce:transition-none", !row.folded && "rotate-90")}
          />
        ) : null}
      </span>
    </span>
  );
}

/** Indent guides: one hairline per two-space level, under the first character of each ancestor. */
function CodeGuides({ node, closing }: { node: JsonNode; closing: boolean }) {
  // An opener or a leaf sits inside `depth` ancestors; so does its closing bracket.
  const levels = node.depth;
  if (levels < 1) return null;
  return (
    <span
      data-slot="json-viewer-guides"
      data-closing={closing || undefined}
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0"
      style={{
        // A hair short of the full indent: a fractional `ch` width is snapped up to a whole pixel, and
        // the sliver that adds would show the next level's line.
        width: `calc(${levels * 2}ch - 2px)`,
        backgroundImage: `repeating-linear-gradient(to right, ${GUIDE_COLOR} 0 1px, transparent 1px 2ch)`,
      }}
    />
  );
}

function CodeRow({
  row,
  closeLine,
  tokens,
  numberWidth,
  query,
  active,
  selected,
  tabStop,
  setSize,
  onActivate,
  onFocusRow,
  onRowKeyDown,
}: CodeRowProps) {
  const { line, folded } = row;
  const { node } = line;
  const rowClass = cn(
    ROW_HEIGHT_CLASS,
    "group/json-row flex w-full items-center bg-[var(--shiki-bg)] hover:bg-muted",
    selected && "bg-accent hover:bg-accent",
  );

  if (line.kind === "close") {
    return (
      <div data-slot="json-viewer-closing" aria-hidden="true" className={rowClass}>
        <Gutter row={row} numberWidth={numberWidth} />
        <span className="relative flex-1 pr-4 whitespace-pre">
          <CodeGuides node={node} closing />
          <LineTokens line={line} tokens={tokens} query="" active={false} />
        </span>
      </div>
    );
  }

  return (
    <div
      role="treeitem"
      data-slot="json-viewer-line"
      data-json-node-id={node.id}
      aria-level={node.depth + 1}
      aria-posinset={node.index + 1}
      aria-setsize={setSize}
      aria-expanded={line.kind === "open" ? !folded : undefined}
      aria-selected={selected}
      tabIndex={tabStop ? 0 : -1}
      onClick={() => {
        onFocusRow(node.id);
        onActivate(row);
      }}
      onFocus={() => onFocusRow(node.id)}
      onKeyDown={(event) => onRowKeyDown(event, row)}
      className={cn(
        rowClass,
        "relative cursor-default outline-none select-none",
        // Drawn on a pseudo-element above the sticky gutter, which would otherwise cover the ring's left edge.
        "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-sm focus-visible:after:ring-1 focus-visible:after:ring-ring focus-visible:after:ring-inset",
      )}
    >
      <Gutter row={row} numberWidth={numberWidth} />
      <span className="relative flex-1 pr-4 whitespace-pre">
        <CodeGuides node={node} closing={false} />
        <LineTokens line={line} tokens={tokens} query={query} active={active} />
        {folded && closeLine ? (
          <>
            <FoldedPlaceholder />
            <span className={TOKEN_CLASS.punctuation}>{closeLine.text.trim()}</span>
            <ItemCount node={node} />
          </>
        ) : null}
      </span>
      <RowActions
        node={node}
        className="sticky right-1 bg-inherit opacity-0 group-hover/json-row:opacity-100 group-focus-visible/json-row:opacity-100"
      />
    </div>
  );
}
