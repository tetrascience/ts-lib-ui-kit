import { diffArrays, diffWordsWithSpace } from "diff";

import type { ChangeObject } from "diff";

/** `split` shows the two texts side by side; `unified` interleaves them in one column. */
export type CodeDiffMode = "split" | "unified";

/** A run of changed characters inside one line: `[start, end)` in UTF-16 units. */
export interface DiffCharRange {
  /** Zero-based line index. */
  line: number;
  start: number;
  end: number;
}

/** One side's share of a diff: which lines changed, and which characters inside them. */
export interface DiffSide {
  /** The text split into lines, the way Shiki splits it. */
  lines: string[];
  /** Zero-based indices of the lines that are removed (original) or added (modified). */
  changedLines: number[];
  /** Changed characters inside a changed line that has a counterpart on the other side. */
  charRanges: DiffCharRange[];
}

/** A block of the diff: a run of unchanged line pairs, or a run of removed and added lines. */
export interface DiffHunk {
  changed: boolean;
  /** Zero-based line indices on each side. Equal in length when the hunk is unchanged. */
  original: number[];
  modified: number[];
}

export interface TextDiff {
  original: DiffSide;
  modified: DiffSide;
  hunks: DiffHunk[];
  /**
   * `true` when the texts differ in more than {@link DIFF_MAX_EDIT_LENGTH}
   * lines and the line diff was given up: the lines the two texts start and
   * end with are unchanged and everything between them is one replaced block.
   */
  coarse: boolean;
}

/** One rendered line of the diff. A side is `undefined` where the row has no line there. */
export interface DiffRow {
  original?: number;
  modified?: number;
  changed: boolean;
}

/** A run of unchanged rows folded away by `collapseUnchanged`. */
export interface DiffFold {
  /** Identifies the run the fold came from, however much of it has since been revealed. */
  key: string;
  hidden: DiffRow[];
}

/** How many rows of a folded run have been revealed again, from each end. */
export interface FoldReveal {
  top: number;
  bottom: number;
}

/** Rows one press of an expand-up or expand-down button reveals. */
export const FOLD_EXPAND_STEP = 20;

/** Unchanged lines kept visible around each change when folding. */
export const FOLD_CONTEXT_LINES = 3;
/** Runs shorter than this are not worth a fold row. */
export const FOLD_MIN_LINES = 3;

/**
 * Most lines that may differ between the two texts, removed and added counted
 * together, before the line diff is given up. jsdiff's search grows with the
 * square of this number: 2,000 costs about 0.2 s, and two 6,000-line texts with
 * nothing in common would otherwise block the page for about 5 s.
 */
export const DIFF_MAX_EDIT_LENGTH = 2000;

/**
 * Most words that may differ between a removed line and the added line it is
 * paired with, removed and added counted together, before the search for the
 * changed characters is given up. Without it a pair of long one-line texts,
 * such as minified JSON, blocks the page: two 62,000-character lines with
 * mostly different values took 3 s. A line that differs in this many words
 * would be emphasised almost whole anyway.
 */
export const LINE_MAX_EDIT_LENGTH = 200;

/**
 * Line endings are not part of a line: CRLF and LF texts split into the same
 * lines. An empty text has no lines, where `"".split` would give one empty
 * line: diffed against a real text it would show as a line removed or added.
 */
const splitLines = (text: string) => (text === "" ? [] : text.split(/\r?\n/));

/** Length of a string without its whitespace. */
const inkLength = (text: string) => text.replace(/\s+/g, "").length;

const range = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);

/**
 * The characters that differ between a removed line and the added line it is
 * paired with. Returns nothing unless the two lines have at least half of the
 * longer one's text in common: below that the line was replaced, not edited,
 * and emphasising most of its characters would only repeat the line tint.
 * Nothing either when the lines differ in more than {@link LINE_MAX_EDIT_LENGTH}
 * words: the search is given up before it can block the page.
 */
function diffLineChars(original: string, modified: string) {
  const removed: Array<[number, number]> = [];
  const added: Array<[number, number]> = [];
  let originalAt = 0;
  let modifiedAt = 0;
  let shared = 0;
  const parts = diffWordsWithSpace(original, modified, { maxEditLength: LINE_MAX_EDIT_LENGTH });
  if (!parts) return { removed: [], added: [] };
  for (const part of parts) {
    const length = part.value.length;
    if (part.removed) {
      removed.push([originalAt, originalAt + length]);
      originalAt += length;
    } else if (part.added) {
      added.push([modifiedAt, modifiedAt + length]);
      modifiedAt += length;
    } else {
      shared += inkLength(part.value);
      originalAt += length;
      modifiedAt += length;
    }
  }
  const edited = shared * 2 >= Math.max(inkLength(original), inkLength(modified));
  return edited && shared > 0 ? { removed, added } : { removed: [], added: [] };
}

/**
 * The diff of two texts too different to line up: the lines they start with in
 * common, the lines they end with in common, and everything between as one
 * replaced block. It takes one pass over the lines, and marks the changed
 * lines on each side as it goes. No characters are emphasised: the lines of
 * the block are not paired with each other.
 */
function replaceMiddle(original: DiffSide, modified: DiffSide, isSameLine: (a: string, b: string) => boolean) {
  const shortest = Math.min(original.lines.length, modified.lines.length);
  let head = 0;
  while (head < shortest && isSameLine(original.lines[head], modified.lines[head])) head += 1;
  let tail = 0;
  while (
    tail < shortest - head &&
    isSameLine(original.lines[original.lines.length - 1 - tail], modified.lines[modified.lines.length - 1 - tail])
  ) {
    tail += 1;
  }
  const removed = range(head, original.lines.length - head - tail);
  const added = range(head, modified.lines.length - head - tail);
  // Assigned, not pushed: spreading a block this size into `push` can overflow the stack.
  original.changedLines = removed;
  modified.changedLines = added;
  const hunks: DiffHunk[] = [];
  if (head > 0) hunks.push({ changed: false, original: range(0, head), modified: range(0, head) });
  hunks.push({ changed: true, original: removed, modified: added });
  if (tail > 0) {
    hunks.push({
      changed: false,
      original: range(original.lines.length - tail, tail),
      modified: range(modified.lines.length - tail, tail),
    });
  }
  return hunks;
}

/**
 * Hunks of a line diff. Marks the changed lines on each side, and the changed
 * characters inside each removed line that an added line pairs with.
 */
function pairedHunks(chunks: Array<ChangeObject<string[]>>, originalSide: DiffSide, modifiedSide: DiffSide) {
  const hunks: DiffHunk[] = [];
  let originalAt = 0;
  let modifiedAt = 0;
  let pending: DiffHunk | undefined;

  const flush = () => {
    if (!pending) return;
    const { original: removed, modified: added } = pending;
    originalSide.changedLines.push(...removed);
    modifiedSide.changedLines.push(...added);
    // Removed and added lines pair up in order; the pair shows what changed inside the line.
    for (let i = 0; i < Math.min(removed.length, added.length); i++) {
      const chars = diffLineChars(originalSide.lines[removed[i]], modifiedSide.lines[added[i]]);
      for (const [start, end] of chars.removed) originalSide.charRanges.push({ line: removed[i], start, end });
      for (const [start, end] of chars.added) modifiedSide.charRanges.push({ line: added[i], start, end });
    }
    hunks.push(pending);
    pending = undefined;
  };

  for (const chunk of chunks) {
    const count = chunk.value.length;
    if (chunk.removed) {
      pending ??= { changed: true, original: [], modified: [] };
      pending.original.push(...range(originalAt, count));
      originalAt += count;
    } else if (chunk.added) {
      pending ??= { changed: true, original: [], modified: [] };
      pending.modified.push(...range(modifiedAt, count));
      modifiedAt += count;
    } else {
      flush();
      hunks.push({ changed: false, original: range(originalAt, count), modified: range(modifiedAt, count) });
      originalAt += count;
      modifiedAt += count;
    }
  }
  flush();
  return hunks;
}

const isSameText = (a: string, b: string) => a === b;
const isSameTrimmedText = (a: string, b: string) => a.trim() === b.trim();

/**
 * Line diff of two texts, with character ranges for the lines that changed in
 * place. Texts that differ in more than {@link DIFF_MAX_EDIT_LENGTH} lines get
 * a coarse diff instead ({@link TextDiff.coarse}).
 */
export function diffTexts(original: string, modified: string, ignoreTrimWhitespace: boolean): TextDiff {
  const originalSide: DiffSide = { lines: splitLines(original), changedLines: [], charRanges: [] };
  const modifiedSide: DiffSide = { lines: splitLines(modified), changedLines: [], charRanges: [] };
  const isSameLine = ignoreTrimWhitespace ? isSameTrimmedText : isSameText;
  const chunks = diffArrays(originalSide.lines, modifiedSide.lines, {
    comparator: isSameLine,
    maxEditLength: DIFF_MAX_EDIT_LENGTH,
  });
  const hunks = chunks
    ? pairedHunks(chunks, originalSide, modifiedSide)
    : replaceMiddle(originalSide, modifiedSide, isSameLine);
  return { original: originalSide, modified: modifiedSide, hunks, coarse: !chunks };
}

/**
 * Lay the hunks out as rows. `split` puts a removed line and the added line it
 * pairs with on one row; `unified` lists the removed lines, then the added ones.
 */
export function toDiffRows(hunks: DiffHunk[], mode: CodeDiffMode): DiffRow[] {
  return hunks.flatMap((hunk): DiffRow[] => {
    if (!hunk.changed) {
      return hunk.original.map((line, i) => ({ original: line, modified: hunk.modified[i], changed: false }));
    }
    if (mode === "unified") {
      return [
        ...hunk.original.map((line) => ({ original: line, changed: true })),
        ...hunk.modified.map((line) => ({ modified: line, changed: true })),
      ];
    }
    return range(0, Math.max(hunk.original.length, hunk.modified.length)).map((i) => ({
      original: hunk.original[i],
      modified: hunk.modified[i],
      changed: true,
    }));
  });
}

/**
 * The unified-diff hunk header (`@@ -17,7 +17,7 @@`) for the lines shown after
 * the fold at `index`: where they start on each side and how many there are.
 * `undefined` when nothing follows the fold.
 */
export function hunkHeaderAfter(rows: Array<DiffRow | DiffFold>, index: number): string | undefined {
  const shown: DiffRow[] = [];
  for (let i = index + 1; i < rows.length; i++) {
    const row = rows[i];
    if ("hidden" in row) break;
    shown.push(row);
  }
  if (shown.length === 0) return undefined;
  const span = (side: "original" | "modified") => {
    const lines = shown.map((row) => row[side]).filter((line) => line !== undefined);
    return lines.length > 0 ? `${lines[0] + 1},${lines.length}` : "0,0";
  };
  return `@@ -${span("original")} +${span("modified")} @@`;
}

/**
 * Fold each run of unchanged rows, keeping {@link FOLD_CONTEXT_LINES} rows of
 * context next to a change. Runs that would hide fewer than
 * {@link FOLD_MIN_LINES} rows are left alone.
 */
export function foldUnchangedRows(rows: DiffRow[]): Array<DiffRow | DiffFold> {
  const folded: Array<DiffRow | DiffFold> = [];
  let start = 0;
  while (start < rows.length) {
    if (rows[start].changed) {
      folded.push(rows[start]);
      start += 1;
      continue;
    }
    let end = start;
    while (end < rows.length && !rows[end].changed) end += 1;
    // No context is owed at the very top or bottom of the diff.
    const hideFrom = start === 0 ? start : start + FOLD_CONTEXT_LINES;
    const hideTo = end === rows.length ? end : end - FOLD_CONTEXT_LINES;
    if (hideTo - hideFrom >= FOLD_MIN_LINES) {
      const hidden = rows.slice(hideFrom, hideTo);
      const fold: DiffFold = { key: `${hidden[0].original}`, hidden };
      folded.push(...rows.slice(start, hideFrom), fold, ...rows.slice(hideTo, end));
    } else {
      folded.push(...rows.slice(start, end));
    }
    start = end;
  }
  return folded;
}

/**
 * Bring back the rows that were expanded out of each fold: `top` rows from the
 * start of the run and `bottom` rows from its end. A fold with nothing left
 * hidden disappears.
 */
export function revealFoldedRows(
  rows: Array<DiffRow | DiffFold>,
  revealed: Readonly<Record<string, FoldReveal>>,
): Array<DiffRow | DiffFold> {
  return rows.flatMap((row) => {
    if (!("hidden" in row)) return row;
    const reveal = revealed[row.key];
    if (!reveal) return row;
    const { hidden } = row;
    if (reveal.top + reveal.bottom >= hidden.length) return hidden;
    const until = hidden.length - reveal.bottom;
    return [
      ...hidden.slice(0, reveal.top),
      { key: row.key, hidden: hidden.slice(reveal.top, until) },
      ...hidden.slice(until),
    ];
  });
}
