import { describe, expect, it } from "vitest";

import { getCodeFoldRanges, getFoldAllLines } from "./code-block";

const json = JSON.stringify({ a: 1, b: { c: [1, 2], d: {} }, e: [] }, null, 2);
// 1 {
// 2   "a": 1,
// 3   "b": {
// 4     "c": [
// 5       1,
// 6       2
// 7     ],
// 8     "d": {}
// 9   },
// 10  "e": []
// 11 }

describe("getCodeFoldRanges", () => {
  it("finds bracketed blocks and the closing line that follows each", () => {
    expect(getCodeFoldRanges(json)).toEqual([
      { start: 1, end: 10, close: 11, depth: 0 },
      { start: 3, end: 8, close: 9, depth: 1 },
      { start: 4, end: 6, close: 7, depth: 2 },
    ]);
  });

  it("folds by indentation alone, keeping blank lines inside their block", () => {
    const python = [
      "def f(n):",
      "    if n < 2:",
      "        return n",
      "",
      "    return f(n - 1)",
      "",
      "print(f(3))",
    ].join("\n");
    expect(getCodeFoldRanges(python)).toEqual([
      { start: 1, end: 5, close: null, depth: 0 },
      { start: 2, end: 3, close: null, depth: 1 },
    ]);
  });

  it("returns nothing for flat or empty code", () => {
    expect(getCodeFoldRanges("")).toEqual([]);
    expect(getCodeFoldRanges('{"a":1}')).toEqual([]);
    expect(getCodeFoldRanges("a\nb\nc")).toEqual([]);
  });

  it("does not join a same-indent line that is not a closing bracket", () => {
    expect(getCodeFoldRanges("if x:\n  y\nelse:\n  z")).toEqual([
      { start: 1, end: 2, close: null, depth: 0 },
      { start: 3, end: 4, close: null, depth: 0 },
    ]);
  });
});

describe("getFoldAllLines", () => {
  it("keeps a single wrapping block open and folds its children", () => {
    expect([...getFoldAllLines(getCodeFoldRanges(json))]).toEqual([3]);
  });

  it("folds every top-level block when there are several", () => {
    expect([...getFoldAllLines(getCodeFoldRanges("if x:\n  y\nelse:\n  z"))]).toEqual([1, 3]);
  });

  it("folds a lone block that has nothing nested in it", () => {
    expect([...getFoldAllLines(getCodeFoldRanges("{\n  a\n}"))]).toEqual([1]);
  });
});
