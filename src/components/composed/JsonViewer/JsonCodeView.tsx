import * as React from "react";

import { buildJsonLines } from "./json-model";
import { useJsonView } from "./shared";

import { CodeBlock } from "@/components/ui/code-block";

/**
 * Option A: the pretty-printed source in a foldable `CodeBlock`.
 *
 * `CodeBlock` owns the highlighting, line numbers and fold controls. This file
 * only translates between the viewer's node-based state and line numbers: an
 * expanded node is an unfolded opening line, the search query is highlighted
 * text, and the selected node and active match are highlighted lines.
 */
export function JsonCodeView() {
  const { tree, expandedIds, onExpandedChange, selectedId, query, activeMatchId, labels } = useJsonView();
  const containerRef = React.useRef<HTMLDivElement>(null);

  const { lines, code } = React.useMemo(() => buildJsonLines(tree), [tree]);
  const openLines = React.useMemo(() => lines.filter((line) => line.kind === "open"), [lines]);
  /** The 1-based line each node starts on. */
  const lineByNodeId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const line of lines) if (line.kind !== "close") map.set(line.node.id, line.index + 1);
    return map;
  }, [lines]);

  const foldedLines = React.useMemo(
    () => new Set(openLines.filter((line) => !expandedIds.has(line.node.id)).map((line) => line.index + 1)),
    [openLines, expandedIds],
  );

  const handleFoldedLinesChange = (next: Set<number>) => {
    // Start from the current set so ids this view does not draw (the tree view's buckets) survive.
    const expanded = new Set(expandedIds);
    for (const line of openLines) {
      if (next.has(line.index + 1)) expanded.delete(line.node.id);
      else expanded.add(line.node.id);
    }
    onExpandedChange(expanded);
  };

  const activeLine = activeMatchId ? lineByNodeId.get(activeMatchId) : undefined;
  const selectedLine = selectedId ? lineByNodeId.get(selectedId) : undefined;
  const highlightLines = React.useMemo(
    () => [selectedLine, activeLine].filter((line): line is number => line !== undefined),
    [selectedLine, activeLine],
  );

  // Brings the active match on screen once its ancestors have unfolded.
  React.useEffect(() => {
    if (activeLine === undefined) return;
    containerRef.current
      ?.querySelector<HTMLElement>(`[data-line="${activeLine}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeLine]);

  return (
    <div ref={containerRef} data-slot="json-viewer-code" className="h-full">
      <CodeBlock
        aria-label={labels.treeLabel}
        code={code}
        language="json"
        showLineNumbers
        foldable
        foldedLines={foldedLines}
        onFoldedLinesChange={handleFoldedLinesChange}
        highlightLines={highlightLines}
        highlightText={query}
        foldLineLabel={labels.foldLine}
        unfoldLineLabel={labels.unfoldLine}
        // Fills the viewer's body and scrolls inside it, so the horizontal scrollbar stays in view
        // however long the document is. The viewer supplies the frame, hence no border of its own.
        className="h-full rounded-none border-0 [&_code]:text-[13px] [&_pre]:py-1 [&_pre]:text-[13px] [&>div]:h-full [&>div]:scroll-pt-(--toolbar-scroll-pad) [&>div]:pt-(--toolbar-body-pad)"
      />
    </div>
  );
}
