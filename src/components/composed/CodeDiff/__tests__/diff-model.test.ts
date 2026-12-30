import { describe, expect, it } from "vitest";

import {
  DIFF_MAX_EDIT_LENGTH,
  diffTexts,
  foldUnchangedRows,
  hunkHeaderAfter,
  LINE_MAX_EDIT_LENGTH,
  revealFoldedRows,
  toDiffRows,
} from "../diff-model";

import type { DiffRow } from "../diff-model";

const unchanged = (count: number, from = 0): DiffRow[] =>
  Array.from({ length: count }, (_, i) => ({ original: from + i, modified: from + i, changed: false }));

describe("diffTexts", () => {
  it("reports changed lines per side and pairs them for character ranges", () => {
    const diff = diffTexts('a\n"version": "1.4.0"\nc', 'a\n"version": "1.5.0"\nc\nd', false);

    expect(diff.original.changedLines).toEqual([1]);
    expect(diff.modified.changedLines).toEqual([1, 3]);
    expect(diff.original.charRanges).toEqual([{ line: 1, start: 14, end: 15 }]);
    expect(diff.modified.charRanges).toEqual([{ line: 1, start: 14, end: 15 }]);
    expect(diff.hunks).toEqual([
      { changed: false, original: [0], modified: [0] },
      { changed: true, original: [1], modified: [1] },
      { changed: false, original: [2], modified: [2] },
      { changed: true, original: [], modified: [3] },
    ]);
  });

  it("splits CRLF text the way Shiki does, so a change of line endings alone is no change", () => {
    expect(diffTexts("a\r\nb", "a\nb", false).hunks).toEqual([{ changed: false, original: [0, 1], modified: [0, 1] }]);
  });

  it("leaves character ranges out when a pair of lines shares no words", () => {
    const diff = diffTexts("alpha beta", "gamma delta", false);
    expect(diff.original.changedLines).toEqual([0]);
    expect(diff.original.charRanges).toEqual([]);
    expect(diff.modified.charRanges).toEqual([]);
  });

  it("leaves character ranges out when a line was replaced rather than edited", () => {
    // The two lines share only the comma.
    const diff = diffTexts("  ],", '    { "id": "export", "format": "csv" }', false);
    expect(diff.original.charRanges).toEqual([]);
    expect(diff.modified.charRanges).toEqual([]);
  });

  it("gives an empty text no lines, so the other text is all added or all removed", () => {
    const created = diffTexts("", "a\nb", false);
    expect(created.original.lines).toEqual([]);
    expect(created.original.changedLines).toEqual([]);
    expect(created.hunks).toEqual([{ changed: true, original: [], modified: [0, 1] }]);

    const deleted = diffTexts("a\nb", "", false);
    expect(deleted.modified.lines).toEqual([]);
    expect(deleted.hunks).toEqual([{ changed: true, original: [0, 1], modified: [] }]);

    expect(diffTexts("", "", false).hunks).toEqual([]);
    // A text that is one line break is still two empty lines.
    expect(diffTexts("\n", "", false).original.lines).toEqual(["", ""]);
  });

  it("gives up on the characters of a line pair that differs in too many words", () => {
    const line = (prefix: string, words: number) =>
      Array.from({ length: words }, (_, i) => `"k${i}":"${prefix}${i}"`).join(",");
    const words = LINE_MAX_EDIT_LENGTH;
    const started = performance.now();
    const diff = diffTexts(line("old", words * 40), line("new", words * 40), false);
    // Unbounded, this pair takes seconds.
    expect(performance.now() - started).toBeLessThan(1000);
    expect(diff.original.changedLines).toEqual([0]);
    expect(diff.original.charRanges).toEqual([]);
    expect(diff.modified.charRanges).toEqual([]);

    // A long line with a few edits still has its changed characters found.
    const edited = line("old", words * 40).replace('"old7"', '"new7"');
    expect(diffTexts(line("old", words * 40), edited, false).modified.charRanges).toHaveLength(1);
  });

  it("reports a change of indentation as a change", () => {
    const diff = diffTexts("if ok:\n    save()\n    delete_raw()", "if ok:\n    save()\ndelete_raw()", false);
    expect(diff.original.changedLines).toEqual([2]);
    expect(diff.modified.changedLines).toEqual([2]);
    // The indentation that went is the part of the line emphasised.
    expect(diff.original.charRanges).toEqual([{ line: 2, start: 0, end: 4 }]);
    expect(diff.modified.charRanges).toEqual([]);
  });

  it("gives up lining up texts that differ in too many lines, keeping their shared start and end", () => {
    const body = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix} ${i}`);
    const half = DIFF_MAX_EDIT_LENGTH / 2;
    const original = ["start", ...body("old", half + 1), "end 1", "end 2"];
    const modified = ["start", ...body("new", half + 5), "end 1", "end 2"];

    const diff = diffTexts(original.join("\n"), modified.join("\n"), false);
    expect(diff.coarse).toBe(true);
    expect(diff.hunks.map((hunk) => [hunk.changed, hunk.original.length, hunk.modified.length])).toEqual([
      [false, 1, 1],
      [true, half + 1, half + 5],
      [false, 2, 2],
    ]);
    expect(diff.hunks[2].original[0]).toBe(half + 2);
    expect(diff.hunks[2].modified[0]).toBe(half + 6);
    expect(diff.original.changedLines).toHaveLength(half + 1);
    expect(diff.modified.changedLines).toHaveLength(half + 5);
    // The block's lines are not paired, so no characters are emphasised.
    expect(diff.original.charRanges).toEqual([]);

    // One line fewer on each side is within the limit and is diffed in full.
    const within = diffTexts(
      ["start", ...body("old", half)].join("\n"),
      ["start", ...body("new", half)].join("\n"),
      false,
    );
    expect(within.coarse).toBe(false);
  });

  it("has no unchanged block to report when coarse texts share no start or end", () => {
    const body = (prefix: string) =>
      Array.from({ length: DIFF_MAX_EDIT_LENGTH }, (_, i) => `${prefix} ${i}`).join("\n");
    const diff = diffTexts(body("old"), body("new"), false);
    expect(diff.coarse).toBe(true);
    expect(diff.hunks).toHaveLength(1);
    expect(diff.hunks[0].changed).toBe(true);
  });

  it("compares the shared start and end of coarse texts the way the line diff would", () => {
    const body = (prefix: string) => Array.from({ length: DIFF_MAX_EDIT_LENGTH }, (_, i) => `${prefix} ${i}`);
    const original = ["  start", ...body("old")].join("\n");
    const modified = ["start", ...body("new")].join("\n");
    expect(diffTexts(original, modified, true).hunks[0]).toEqual({ changed: false, original: [0], modified: [0] });
    expect(diffTexts(original, modified, false).hunks[0].changed).toBe(true);
  });

  it("treats lines that differ only in surrounding whitespace as unchanged when asked to", () => {
    expect(diffTexts("  a\nb", "a  \nb", true).hunks).toEqual([{ changed: false, original: [0, 1], modified: [0, 1] }]);
    expect(diffTexts("  a\nb", "a  \nb", false).original.changedLines).toEqual([0]);
  });
});

describe("toDiffRows", () => {
  const { hunks } = diffTexts("a\nb\nc\nd", "a\nB\nd\ne", false);

  it("pairs removed and added lines on one row in split mode", () => {
    expect(toDiffRows(hunks, "split")).toEqual([
      { original: 0, modified: 0, changed: false },
      { original: 1, modified: 1, changed: true },
      { original: 2, modified: undefined, changed: true },
      { original: 3, modified: 2, changed: false },
      { original: undefined, modified: 3, changed: true },
    ]);
  });

  it("lists removed lines before added ones in unified mode", () => {
    expect(toDiffRows(hunks, "unified")).toEqual([
      { original: 0, modified: 0, changed: false },
      { original: 1, changed: true },
      { original: 2, changed: true },
      { modified: 1, changed: true },
      { original: 3, modified: 2, changed: false },
      { modified: 3, changed: true },
    ]);
  });
});

describe("foldUnchangedRows", () => {
  it("keeps three lines of context beside a change and folds the rest", () => {
    const change: DiffRow = { original: 10, modified: 10, changed: true };
    const folded = foldUnchangedRows([...unchanged(10), change, ...unchanged(10, 11)]);

    expect(folded).toEqual([
      { key: "0", hidden: unchanged(7) },
      ...unchanged(3, 7),
      change,
      ...unchanged(3, 11),
      { key: "14", hidden: unchanged(7, 14) },
    ]);
  });

  it("leaves a run alone when it would hide fewer than three lines", () => {
    const first: DiffRow = { original: 0, modified: 0, changed: true };
    const last: DiffRow = { original: 9, modified: 9, changed: true };
    const rows = [first, ...unchanged(8, 1), last];
    expect(foldUnchangedRows(rows)).toEqual(rows);
  });

  it("folds a diff with no changes into one row", () => {
    expect(foldUnchangedRows(unchanged(5))).toEqual([{ key: "0", hidden: unchanged(5) }]);
  });
});

describe("hunkHeaderAfter", () => {
  it("gives the start and length of the lines shown after a fold, per side", () => {
    const rows = [
      { key: "0", hidden: unchanged(7) },
      ...unchanged(3, 7),
      { original: 10, changed: true },
      { modified: 10, changed: true },
      { modified: 11, changed: true },
      { key: "11", hidden: unchanged(4, 11) },
    ];
    expect(hunkHeaderAfter(rows, 0)).toBe("@@ -8,4 +8,5 @@");
    expect(hunkHeaderAfter(rows, rows.length - 1)).toBeUndefined();
  });

  it("writes 0,0 for a side with no lines in the hunk", () => {
    expect(
      hunkHeaderAfter(
        [
          { key: "0", hidden: unchanged(3) },
          { modified: 3, changed: true },
        ],
        0,
      ),
    ).toBe("@@ -0,0 +4,1 @@");
  });
});

describe("revealFoldedRows", () => {
  const change: DiffRow = { original: 50, modified: 50, changed: true };
  const rows = [{ key: "0", hidden: unchanged(50) }, change];

  it("leaves a fold alone until something is revealed from it", () => {
    expect(revealFoldedRows(rows, {})).toEqual(rows);
  });

  it("reveals rows from either end of the run and keeps the fold's key", () => {
    expect(revealFoldedRows(rows, { "0": { top: 5, bottom: 20 } })).toEqual([
      ...unchanged(5),
      { key: "0", hidden: unchanged(25, 5) },
      ...unchanged(20, 30),
      change,
    ]);
  });

  it("drops the fold once nothing is left hidden", () => {
    expect(revealFoldedRows(rows, { "0": { top: 40, bottom: 20 } })).toEqual([...unchanged(50), change]);
  });
});
