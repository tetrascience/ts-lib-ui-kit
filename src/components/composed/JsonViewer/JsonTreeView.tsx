import * as React from "react";

import { BUCKET_SIZE, bracketsOf, bucketId, isContainer, formatPrimitive } from "./json-model";
import {
  CODE_FONT_CLASS,
  FoldedPlaceholder,
  GUIDE_COLOR,
  HighlightedText,
  ItemCount,
  ROW_HEIGHT_CLASS,
  RowActions,
  TOKEN_CLASS,
  handleCopyShortcut,
  useJsonView,
} from "./shared";

import type { JsonNode } from "./json-model";

import { Tree, TreeItem, TreeItemGroup, TreeItemLabel, useTreeItem } from "@/components/ui/tree";
import { cn } from "@/lib/utils";

/**
 * Option B: the kit's `Tree`, skinned as code.
 *
 * `Tree` supplies the roving tab stop, arrow keys, typeahead, `*` and the ARIA
 * wiring; this file only decides what a row looks like. Colours come straight
 * from the `--shiki-*` tokens, so no highlighter runs.
 */

/** Strings longer than this are clipped in the row; the full value is one copy away. */
const MAX_STRING_LENGTH = 160;

const ROW_CLASS = cn(CODE_FONT_CLASS, ROW_HEIGHT_CLASS, "group/json-row rounded-sm font-normal text-[var(--shiki-fg)]");

/**
 * Vertical indent guides, one per ancestor level, drawn as a single repeating
 * gradient on the row. Each line sits on the centre of that level's chevron
 * column, so it runs from under a folded-open bracket down to its closing one.
 */
function IndentGuides({ level }: { level: number }) {
  if (level < 2) return null;
  return (
    <span
      data-slot="json-viewer-guides"
      aria-hidden="true"
      className="pointer-events-none absolute -top-px -bottom-px"
      style={{
        left: "calc(0.25rem + 7px)",
        width: `calc(var(--tree-indent) * ${level - 1})`,
        backgroundImage: `repeating-linear-gradient(to right, ${GUIDE_COLOR} 0 1px, transparent 1px var(--tree-indent))`,
      }}
    />
  );
}

function Punctuation({ children }: { children: string }) {
  // Hidden from assistive tech: the row then reads `category: "event"`, and typeahead matches the
  // key's first letter rather than its opening quote.
  return (
    <span aria-hidden="true" className={TOKEN_CLASS.punctuation}>
      {children}
    </span>
  );
}

function NodeValue({ node, expanded }: { node: JsonNode; expanded: boolean }) {
  const { query, matchIds, activeMatchId } = useJsonView();

  if (!isContainer(node)) {
    const text = formatPrimitive(node);
    const clipped = text.length > MAX_STRING_LENGTH ? `${text.slice(0, MAX_STRING_LENGTH)}…` : text;
    return (
      <span className={TOKEN_CLASS[node.kind]}>
        {matchIds.has(node.id) ? (
          <HighlightedText text={clipped} query={query} active={activeMatchId === node.id} />
        ) : (
          clipped
        )}
      </span>
    );
  }

  const [open, close] = bracketsOf(node);
  if (node.children.length === 0) return <span className={TOKEN_CLASS.punctuation}>{open + close}</span>;
  if (expanded) return <span className={TOKEN_CLASS.punctuation}>{open}</span>;
  return (
    <>
      <span className={TOKEN_CLASS.punctuation}>{open}</span>
      <FoldedPlaceholder />
      <span className={TOKEN_CLASS.punctuation}>{close}</span>
    </>
  );
}

function NodeRow({ node, expanded }: { node: JsonNode; expanded: boolean }) {
  const { level } = useTreeItem();
  const { query, matchIds, activeMatchId } = useJsonView();
  const collapsedContainer = isContainer(node) && node.children.length > 0 && !expanded;

  return (
    // Clips itself, so the label's own truncation tooltip (which would repeat the whole row) never
    // has anything to reveal.
    <span className="block truncate">
      <IndentGuides level={level} />
      {typeof node.key === "string" ? (
        <>
          <span aria-hidden="true" className={TOKEN_CLASS.key}>
            &quot;
          </span>
          <span className={TOKEN_CLASS.key}>
            {matchIds.has(node.id) ? (
              <HighlightedText text={node.key} query={query} active={activeMatchId === node.id} />
            ) : (
              node.key
            )}
          </span>
          <span aria-hidden="true" className={TOKEN_CLASS.key}>
            &quot;
          </span>
          <span className={TOKEN_CLASS.punctuation}>: </span>
        </>
      ) : null}
      {/* An array element has no key in the source; its index names it for a screen reader. */}
      {typeof node.key === "number" ? <span className="sr-only">{node.key}: </span> : null}
      <NodeValue node={node} expanded={expanded} />
      {collapsedContainer || !isContainer(node) || node.children.length === 0 ? (
        <Punctuation>{node.isLast ? "" : ","}</Punctuation>
      ) : null}
      {collapsedContainer ? <ItemCount node={node} /> : null}
    </span>
  );
}

/** The closing bracket of an expanded container: decoration, not a node. */
function ClosingRow({ node }: { node: JsonNode }) {
  const { level } = useTreeItem();
  return (
    <div
      data-slot="json-viewer-closing"
      aria-hidden="true"
      // The transparent border and the inset mirror `TreeItemLabel`, so the guides and the bracket
      // land on the same columns as in the rows above. 1.25rem is the chevron plus its gap.
      style={{ paddingInlineStart: `calc(var(--tree-indent) * ${level - 1} + 1.5rem)` }}
      className={cn(
        CODE_FONT_CLASS,
        ROW_HEIGHT_CLASS,
        "relative flex items-center border border-transparent",
        TOKEN_CLASS.punctuation,
      )}
    >
      <IndentGuides level={level} />
      {bracketsOf(node)[1]}
      {node.isLast ? "" : ","}
    </div>
  );
}

/** Children of `node` as direct `TreeItem`-bearing elements, bucketed when there are too many. */
function renderChildren(node: JsonNode) {
  if (node.children.length <= BUCKET_SIZE) {
    return node.children.map((child) => <JsonTreeNode key={child.id} node={child} />);
  }
  const buckets: React.ReactNode[] = [];
  for (let start = 0; start < node.children.length; start += BUCKET_SIZE) {
    buckets.push(<JsonTreeBucket key={start} parent={node} start={start} />);
  }
  return buckets;
}

/** An index range of a large container (`[100 … 199]`), rendered only once opened. */
function JsonTreeBucket({ parent, start }: { parent: JsonNode; start: number }) {
  const { expandedIds } = useJsonView();
  const id = bucketId(parent.id, start);
  const end = Math.min(start + BUCKET_SIZE, parent.children.length);

  return (
    <TreeItem id={id} hasChildren>
      <TreeItemLabel size="sm" className={ROW_CLASS}>
        <span className="block truncate text-[var(--shiki-comment)]">
          <BucketGuides />[{start} … {end - 1}]
        </span>
      </TreeItemLabel>
      {expandedIds.has(id) ? (
        <TreeItemGroup>
          {parent.children.slice(start, end).map((child) => (
            <JsonTreeNode key={child.id} node={child} />
          ))}
        </TreeItemGroup>
      ) : null}
    </TreeItem>
  );
}

function BucketGuides() {
  const { level } = useTreeItem();
  return <IndentGuides level={level} />;
}

function JsonTreeNode({ node }: { node: JsonNode }) {
  const view = useJsonView();
  const hasChildren = isContainer(node) && node.children.length > 0;
  const expanded = hasChildren && view.expandedIds.has(node.id);

  return (
    <TreeItem
      id={node.id}
      hasChildren={hasChildren}
      data-json-node-id={node.id}
      onKeyDown={(event) => {
        // Every ancestor row sees the bubbled key press; only the focused one acts on it.
        if (event.target === event.currentTarget) handleCopyShortcut(event, node, view);
      }}
      className="focus-visible:[&>[data-slot=tree-item-label]_[data-slot=json-viewer-row-actions]]:opacity-100"
    >
      <TreeItemLabel
        size="sm"
        className={ROW_CLASS}
        trailing={<RowActions node={node} className="opacity-0 group-hover/json-row:opacity-100" />}
      >
        <NodeRow node={node} expanded={expanded} />
      </TreeItemLabel>
      {expanded ? <TreeItemGroup>{renderChildren(node)}</TreeItemGroup> : null}
      {expanded ? <ClosingRow node={node} /> : null}
    </TreeItem>
  );
}

export function JsonTreeView() {
  const { tree, expandedIds, onExpandedChange, selectedId, onSelect, labels } = useJsonView();

  return (
    <Tree
      data-slot="json-viewer-tree"
      aria-label={labels.treeLabel}
      guides="none"
      expandedIds={expandedIds}
      onExpandedChange={onExpandedChange}
      selectedId={selectedId}
      onSelectedChange={onSelect}
      className="min-w-0 p-1"
    >
      <JsonTreeNode node={tree.root} />
    </Tree>
  );
}
