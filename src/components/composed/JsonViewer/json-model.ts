/**
 * Pure data model behind `JsonViewer` (UXT-52 proof of concept).
 *
 * Both views read the same node tree: the tree view renders it as nested
 * `TreeItem`s, the code view flattens it into source lines. Node ids are JSON
 * Pointers rooted at `$`, so expansion, selection and search results carry
 * over when the view is switched.
 */

export type JsonPathSegment = string | number;

export type JsonNodeKind = "object" | "array" | "string" | "number" | "boolean" | "null";

export interface JsonNode {
  /** JSON Pointer rooted at `$` (`$/source/tracking`). Unique within a tree. */
  id: string;
  /** Property name or array index; `null` for the root. */
  key: JsonPathSegment | null;
  path: JsonPathSegment[];
  depth: number;
  kind: JsonNodeKind;
  value: unknown;
  parentId: string | null;
  /** Position among the parent's children. */
  index: number;
  isLast: boolean;
  /** Empty for primitives and for empty containers. */
  children: JsonNode[];
}

export interface JsonTree {
  root: JsonNode;
  /** Every node, in document (pre-order) sequence. */
  nodes: JsonNode[];
  byId: Map<string, JsonNode>;
  maxDepth: number;
}

export const ROOT_ID = "$";

/** Containers with more children than this are split into index-range buckets by the tree view. */
export const BUCKET_SIZE = 100;

/** "Expand all" stops at the deepest level that keeps the rendered node count under this. */
export const EXPAND_ALL_MAX_NODES = 2000;

function kindOf(value: unknown): JsonNodeKind {
  if (Array.isArray(value)) return "array";
  if (value === null || value === undefined) return "null";
  switch (typeof value) {
    case "object":
      return "object";
    case "string":
      return "string";
    case "boolean":
      return "boolean";
    case "number":
    case "bigint":
      return "number";
    default:
      return "string";
  }
}

function childId(parentId: string, key: JsonPathSegment) {
  return `${parentId}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

export function isContainer(node: JsonNode) {
  return node.kind === "object" || node.kind === "array";
}

export function buildJsonTree(value: unknown): JsonTree {
  const nodes: JsonNode[] = [];
  const byId = new Map<string, JsonNode>();
  let maxDepth = 0;

  const visit = (nodeValue: unknown, key: JsonPathSegment | null, parent: JsonNode | null, index: number): JsonNode => {
    const node: JsonNode = {
      id: parent && key !== null ? childId(parent.id, key) : ROOT_ID,
      key,
      path: parent && key !== null ? [...parent.path, key] : [],
      depth: parent ? parent.depth + 1 : 0,
      kind: kindOf(nodeValue),
      value: nodeValue,
      parentId: parent ? parent.id : null,
      index,
      isLast: true,
      children: [],
    };
    nodes.push(node);
    byId.set(node.id, node);
    if (node.depth > maxDepth) maxDepth = node.depth;

    if (node.kind === "array") {
      const items = nodeValue as unknown[];
      node.children = items.map((item, itemIndex) => visit(item, itemIndex, node, itemIndex));
    } else if (node.kind === "object") {
      const entries = Object.entries(nodeValue as Record<string, unknown>);
      node.children = entries.map(([entryKey, entryValue], entryIndex) =>
        visit(entryValue, entryKey, node, entryIndex),
      );
    }
    for (const [childIndex, child] of node.children.entries()) {
      child.isLast = childIndex === node.children.length - 1;
    }
    return node;
  };

  const root = visit(value, null, null, 0);
  return { root, nodes, byId, maxDepth };
}

/** A primitive as it is written in JSON source: strings quoted and escaped. */
export function formatPrimitive(node: JsonNode): string {
  if (node.kind === "string") return JSON.stringify(String(node.value));
  if (node.kind === "null") return "null";
  return String(node.value);
}

/** The opening and closing bracket of a container node. */
export function bracketsOf(node: JsonNode): [string, string] {
  return node.kind === "array" ? ["[", "]"] : ["{", "}"];
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** JSONPath (RFC 9535 shorthand where the name allows it): `$.source.tags[0]["user-agent"]`. */
export function toJsonPath(path: readonly JsonPathSegment[]): string {
  let result = "$";
  for (const segment of path) {
    if (typeof segment === "number") result += `[${segment}]`;
    else if (IDENTIFIER.test(segment)) result += `.${segment}`;
    else result += `[${JSON.stringify(segment)}]`;
  }
  return result;
}

/** What "copy value" puts on the clipboard: raw text for a string, JSON for everything else. */
export function toClipboardValue(node: JsonNode): string {
  if (node.kind === "string") return String(node.value);
  if (isContainer(node)) return JSON.stringify(node.value, null, 2);
  return formatPrimitive(node);
}

export function bucketId(parentId: string, start: number) {
  return `${parentId}#${start}`;
}

/**
 * Ids that must be expanded for `id` to be visible: every ancestor, plus the
 * index-range bucket holding each step when the tree view has split a large
 * container. The code view ignores the bucket ids.
 */
export function getAncestorIds(tree: JsonTree, id: string): string[] {
  const ids: string[] = [];
  let node = tree.byId.get(id);
  while (node?.parentId) {
    const parent = tree.byId.get(node.parentId);
    if (!parent) break;
    if (parent.children.length > BUCKET_SIZE) {
      ids.push(bucketId(parent.id, Math.floor(node.index / BUCKET_SIZE) * BUCKET_SIZE));
    }
    ids.push(parent.id);
    node = parent;
  }
  return ids;
}

/** Ids of the non-empty containers shallower than `depth`. */
export function getExpandableIds(tree: JsonTree, depth: number): string[] {
  return tree.nodes
    .filter((node) => isContainer(node) && node.children.length > 0 && node.depth < depth)
    .map((node) => node.id);
}

/**
 * The expansion set for "expand all". A large document is expanded only as
 * deep as keeps the rendered node count under `maxNodes`; `depth` reports how
 * far that was so the caller can say so.
 */
export function getExpandAllIds(
  tree: JsonTree,
  maxNodes = EXPAND_ALL_MAX_NODES,
): { ids: string[]; depth: number; complete: boolean } {
  const countByDepth: number[] = Array.from({ length: tree.maxDepth + 1 }, () => 0);
  for (const node of tree.nodes) countByDepth[node.depth] += 1;

  let visible = 0;
  let depth = 0;
  for (let level = 0; level <= tree.maxDepth; level += 1) {
    visible += countByDepth[level];
    if (level > 1 && visible > maxNodes) break;
    depth = level;
  }
  return { ids: getExpandableIds(tree, depth), depth, complete: depth >= tree.maxDepth };
}

/** Ids of the nodes whose key or primitive value contains `query`, in document order. */
export function searchJsonTree(tree: JsonTree, query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches: string[] = [];
  for (const node of tree.nodes) {
    const keyHit = typeof node.key === "string" && node.key.toLowerCase().includes(needle);
    const valueHit = !isContainer(node) && formatPrimitive(node).toLowerCase().includes(needle);
    if (keyHit || valueHit) matches.push(node.id);
  }
  return matches;
}

/** Start/end offsets of every case-insensitive occurrence of `query` in `text`. */
export function findRanges(text: string, query: string): [number, number][] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const haystack = text.toLowerCase();
  const ranges: [number, number][] = [];
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    ranges.push([from, from + needle.length]);
    from = haystack.indexOf(needle, from + needle.length);
  }
  return ranges;
}

/* -------------------------------------------------------------------------------------------------
 * Source lines (code view)
 * -----------------------------------------------------------------------------------------------*/

export interface JsonLine {
  /** Zero-based line number in the pretty-printed source. */
  index: number;
  node: JsonNode;
  /** `open` and `close` are the two bracket lines of a non-empty container. */
  kind: "open" | "close" | "leaf";
  text: string;
  /** For an `open` line, the index of its `close` line; otherwise -1. */
  closeIndex: number;
}

const INDENT = "  ";

/**
 * Pretty-prints the tree one line per node, keeping the node behind every
 * line. `code` is byte-for-byte what `JSON.stringify(value, null, 2)` returns,
 * so a tokenizer run over it yields token lines that index 1:1 with `lines`.
 */
export function buildJsonLines(tree: JsonTree): { lines: JsonLine[]; code: string } {
  const lines: JsonLine[] = [];

  const emit = (node: JsonNode, parentKind: JsonNodeKind | null) => {
    const indent = INDENT.repeat(node.depth);
    const keyPart = parentKind === "object" ? `${JSON.stringify(String(node.key))}: ` : "";
    const comma = node.isLast ? "" : ",";

    if (!isContainer(node)) {
      lines.push({
        index: lines.length,
        node,
        kind: "leaf",
        text: `${indent}${keyPart}${formatPrimitive(node)}${comma}`,
        closeIndex: -1,
      });
      return;
    }

    const [open, close] = bracketsOf(node);
    if (node.children.length === 0) {
      lines.push({
        index: lines.length,
        node,
        kind: "leaf",
        text: `${indent}${keyPart}${open}${close}${comma}`,
        closeIndex: -1,
      });
      return;
    }

    const openLine: JsonLine = {
      index: lines.length,
      node,
      kind: "open",
      text: `${indent}${keyPart}${open}`,
      closeIndex: -1,
    };
    lines.push(openLine);
    for (const child of node.children) emit(child, node.kind);
    openLine.closeIndex = lines.length;
    lines.push({ index: lines.length, node, kind: "close", text: `${indent}${close}${comma}`, closeIndex: -1 });
  };

  emit(tree.root, null);
  return { lines, code: lines.map((line) => line.text).join("\n") };
}
