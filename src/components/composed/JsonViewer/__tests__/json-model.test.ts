import { describe, expect, it } from "vitest";

import {
  BUCKET_SIZE,
  ROOT_ID,
  bucketId,
  buildJsonLines,
  buildJsonTree,
  findRanges,
  getAncestorIds,
  getExpandAllIds,
  getExpandableIds,
  searchJsonTree,
  toClipboardValue,
  toJsonPath,
} from "../json-model";

const sample = {
  name: "run",
  count: 3,
  ok: true,
  none: null,
  empty: {},
  list: [1, "two", { deep: [] }],
  "odd key/with~chars": { "a.b": 1 },
};

describe("buildJsonTree", () => {
  it("indexes every node by a unique pointer id", () => {
    const tree = buildJsonTree(sample);
    expect(tree.root.id).toBe(ROOT_ID);
    expect(tree.byId.size).toBe(tree.nodes.length);
    expect(tree.byId.get("$/list/2/deep")?.kind).toBe("array");
    expect(tree.byId.get("$/odd key~1with~0chars/a.b")?.value).toBe(1);
  });

  it("records depth, position and last-sibling flags", () => {
    const tree = buildJsonTree(sample);
    const two = tree.byId.get("$/list/1");
    expect(two).toMatchObject({ depth: 2, index: 1, isLast: false, parentId: "$/list" });
    expect(tree.byId.get("$/list/2")?.isLast).toBe(true);
    expect(tree.maxDepth).toBe(3);
  });

  it("shows values JSON cannot hold as text or numbers instead of failing", () => {
    const tree = buildJsonTree({ big: 12345678901234567890n, missing: undefined, handler: Symbol.for("x") });
    expect(tree.byId.get("$/big")?.kind).toBe("number");
    expect(tree.byId.get("$/missing")?.kind).toBe("null");
    expect(tree.byId.get("$/handler")?.kind).toBe("string");
  });

  it("treats a primitive root as a single node", () => {
    const tree = buildJsonTree("just text");
    expect(tree.nodes).toHaveLength(1);
    expect(tree.root.kind).toBe("string");
  });
});

describe("buildJsonLines", () => {
  it.each([sample, [], {}, [[], [{}]], "text", 42, null])("prints exactly what JSON.stringify does", (value) => {
    const { code, lines } = buildJsonLines(buildJsonTree(value));
    expect(code).toBe(JSON.stringify(value, null, 2));
    expect(lines).toHaveLength(code.split("\n").length);
  });

  it("pairs each opening line with its closing line", () => {
    const { lines } = buildJsonLines(buildJsonTree(sample));
    const open = lines.find((line) => line.node.id === "$/list" && line.kind === "open");
    expect(open).toBeDefined();
    const close = lines[open?.closeIndex ?? -1];
    expect(close).toMatchObject({ kind: "close", text: "  ]," });
    expect(close.node.id).toBe("$/list");
  });

  it("prints an empty container on one line", () => {
    const { lines } = buildJsonLines(buildJsonTree(sample));
    expect(lines.find((line) => line.node.id === "$/empty")).toMatchObject({ kind: "leaf", text: '  "empty": {},' });
  });
});

describe("toJsonPath", () => {
  it("uses dot shorthand for identifiers and brackets otherwise", () => {
    expect(toJsonPath([])).toBe("$");
    expect(toJsonPath(["source", "tags", 0])).toBe("$.source.tags[0]");
    expect(toJsonPath(["user-agent", "a.b"])).toBe('$["user-agent"]["a.b"]');
  });
});

describe("toClipboardValue", () => {
  it("copies strings raw and everything else as JSON", () => {
    const tree = buildJsonTree(sample);
    expect(toClipboardValue(tree.byId.get("$/name")!)).toBe("run");
    expect(toClipboardValue(tree.byId.get("$/none")!)).toBe("null");
    expect(toClipboardValue(tree.byId.get("$/list")!)).toBe(JSON.stringify(sample.list, null, 2));
  });
});

describe("search", () => {
  it("matches keys and primitive values case-insensitively, in document order", () => {
    const tree = buildJsonTree({ Alpha: "beta", nested: { beta: 1, other: "ALPHA" } });
    expect(searchJsonTree(tree, "alpha")).toEqual(["$/Alpha", "$/nested/other"]);
    expect(searchJsonTree(tree, "beta")).toEqual(["$/Alpha", "$/nested/beta"]);
    expect(searchJsonTree(tree, "  ")).toEqual([]);
  });

  it("finds every occurrence within a string", () => {
    expect(findRanges("User and user", "user")).toEqual([
      [0, 4],
      [9, 13],
    ]);
    expect(findRanges("anything", "")).toEqual([]);
  });
});

describe("expansion helpers", () => {
  it("lists ancestors from the nearest outward", () => {
    const tree = buildJsonTree(sample);
    expect(getAncestorIds(tree, "$/list/2/deep")).toEqual(["$/list/2", "$/list", ROOT_ID]);
    expect(getAncestorIds(tree, ROOT_ID)).toEqual([]);
  });

  it("includes the index-range bucket of a large container", () => {
    const tree = buildJsonTree({ rows: Array.from({ length: BUCKET_SIZE * 2 + 5 }, (_, index) => ({ index })) });
    expect(getAncestorIds(tree, "$/rows/150/index")).toEqual([
      "$/rows/150",
      bucketId("$/rows", BUCKET_SIZE),
      "$/rows",
      ROOT_ID,
    ]);
  });

  it("expands only non-empty containers above the depth", () => {
    const tree = buildJsonTree(sample);
    expect(getExpandableIds(tree, 1)).toEqual([ROOT_ID]);
    expect(getExpandableIds(tree, 2)).toEqual([ROOT_ID, "$/list", "$/odd key~1with~0chars"]);
  });

  it("expands a small document completely", () => {
    const tree = buildJsonTree(sample);
    expect(getExpandAllIds(tree)).toMatchObject({ complete: true, depth: tree.maxDepth });
  });

  it("stops at the depth that fits the node budget", () => {
    const tree = buildJsonTree({ rows: Array.from({ length: 50 }, (_, index) => ({ index, tags: ["a", "b"] })) });
    // Depth 0-2 is 1 + 1 + 50 nodes; depth 3 adds another 100.
    const result = getExpandAllIds(tree, 60);
    expect(result).toMatchObject({ complete: false, depth: 2 });
    expect(result.ids).toEqual([ROOT_ID, "$/rows"]);
  });
});
