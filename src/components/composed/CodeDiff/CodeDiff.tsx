import { ArrowDownFromLineIcon, ArrowUpFromLineIcon, UnfoldVerticalIcon } from "lucide-react";
import * as React from "react";

import {
  diffTexts,
  FOLD_EXPAND_STEP,
  foldUnchangedRows,
  hunkHeaderAfter,
  revealFoldedRows,
  toDiffRows,
} from "./diff-model";
import {
  ADDED_LINE_TINT,
  ADDED_MARKER_TEXT,
  FOLD_GUTTER,
  FOLD_SURFACE,
  QUIET_SURFACE,
  REMOVED_LINE_TINT,
  REMOVED_MARKER_TEXT,
  SUBTLE_TEXT,
  TOKEN_TEXT,
} from "./diff-styles";
import { classesOf, highlightDiff, lineKindOf } from "./highlight-diff";

import type { CodeDiffMode, DiffFold, DiffRow, FoldReveal, TextDiff } from "./diff-model";
import type { DiffLineNode, HighlightedDiff } from "./highlight-diff";
import type { ToolbarVariant } from "@/components/ui/toolbar";

import {
  Toolbar,
  ToolbarActions,
  ToolbarMain,
  ToolbarSummary,
  ToolbarTitle,
  toolbarBodyVars,
} from "@/components/ui/toolbar";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

export interface CodeDiffProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** The "before" text, shown on the left in `split` mode. */
  original: string;
  /** The "after" text, shown on the right in `split` mode. */
  modified: string;
  /**
   * Language used to syntax-highlight both sides (`"json"`, `"python"`, …): any
   * language of the kit's Shiki highlighter, including those added with
   * `registerCodeBlockLanguage`. Anything else renders as plain text.
   */
  language?: string;
  /** Layout of the diff. `split` stays side by side at every width. */
  mode?: CodeDiffMode;
  /**
   * Tallest the viewer may grow. A number is pixels. By default it is as tall
   * as the diff; with a limit, a longer diff scrolls inside the viewer.
   */
  maxHeight?: number | string;
  /** Show line numbers. */
  lineNumbers?: boolean;
  /** Wrap long lines instead of scrolling horizontally. */
  wordWrap?: boolean;
  /** Fold runs of unchanged lines, leaving a few lines of context around each change. */
  collapseUnchanged?: boolean;
  /**
   * Treat lines that differ only in leading or trailing whitespace as
   * unchanged. Off by default, so a change of indentation shows as a change:
   * in Python or YAML it changes what the text means. Line endings are never
   * compared, whatever this is set to: a text that only went from CRLF to LF
   * shows no change.
   */
  ignoreTrimWhitespace?: boolean;
  /** Name of the file or document, at the start of the toolbar. */
  filename?: React.ReactNode;
  /** Your own controls at the end of the toolbar: `icon-sm` ghost buttons fit it. */
  actions?: React.ReactNode;
  /**
   * Where the toolbar sits, once `filename` or `actions` gives it something to
   * show: `floating` is a glass card the diff scrolls under, `attached` a strip
   * above it, for a diff beside a `CodeBlock`.
   */
  toolbar?: ToolbarVariant;
  /** Accessible name of the toolbar. Defaults to `filename` when that is text. */
  toolbarLabel?: string;
  /** The toolbar's summary of the diff, given how many lines it adds and removes. */
  changeSummaryLabel?: (addedLineCount: number, removedLineCount: number) => string;
  /** Screen-reader heading of the columns holding the `original` text and its line numbers. */
  originalLabel?: string;
  /** Screen-reader heading of the columns holding the `modified` text and its line numbers. */
  modifiedLabel?: string;
  /** Text shown while the highlighter loads. */
  loadingLabel?: string;
  /** Accessible name of the diff while it is large enough to scroll, when it becomes a tab stop. */
  scrollRegionLabel?: string;
  /** Accessible name and tooltip of the button that reveals a folded run of unchanged lines, given how many it hides. */
  expandUnchangedLabel?: (hiddenLineCount: number) => string;
  /**
   * Accessible name and tooltip of the button that reveals the next 20 hidden
   * lines above the code below a fold. Folds of more than 20 lines open in steps.
   */
  expandUpLabel?: string;
  /** As `expandUpLabel`, for the button that reveals the next 20 hidden lines below the code above a fold. */
  expandDownLabel?: string;
  /**
   * Controls for one line, such as an "add comment" button or a menu, rendered
   * in a gutter column beside the line's code. Called for every line shown;
   * return `null` for a line that has none. Declaring the prop adds the column.
   */
  renderLineActions?: (line: CodeDiffLine) => React.ReactNode;
  /**
   * Controls at the right-hand end of a line, such as a menu button, rendered
   * in a column after the line's code. Called for every line shown; return
   * `null` for a line that has none. Declaring the prop adds the column.
   */
  renderLineEndActions?: (line: CodeDiffLine) => React.ReactNode;
  /**
   * When a line's actions show, at either end: `hover` (default) reveals them while the
   * pointer is over the line on that side, while focus is inside them, or
   * while one of them is expanded (`aria-expanded="true"`); on a device
   * without hover they always show.
   */
  lineActionsVisibility?: "hover" | "always";
  /**
   * Content attached to one line and rendered in a full-width row beneath it,
   * such as a comment thread or a lint message. Called for every line shown;
   * return `null` for a line that has none. It starts where the line's actions
   * and code do, to the right of the line numbers, and in `split` mode sits
   * under its own side of the diff.
   */
  renderLineAnnotation?: (line: CodeDiffLine) => React.ReactNode;
}

/** One line of the diff, as handed to the `renderLine…` props. */
export interface CodeDiffLine {
  /**
   * Which text the line belongs to. An unchanged line in `unified` mode is
   * shown once and reported as `modified`.
   */
  side: "original" | "modified";
  /** One-based line number within that text. */
  lineNumber: number;
  /** Whether the line was added, removed or left as it was. */
  kind: "added" | "removed" | "unchanged";
  /** The line's text, without its line break. */
  text: string;
}

type DiffSideName = CodeDiffLine["side"];
type CellKind = CodeDiffLine["kind"] | "filler";

const CELL_TINT: Record<CellKind, string | undefined> = {
  added: ADDED_LINE_TINT,
  removed: REMOVED_LINE_TINT,
  unchanged: undefined,
  // The other side has a line here and this one does not.
  filler: QUIET_SURFACE,
};

const MARKER: Record<CellKind, { sign: string; className?: string }> = {
  added: { sign: "+", className: ADDED_MARKER_TEXT },
  removed: { sign: "-", className: REMOVED_MARKER_TEXT },
  unchanged: { sign: "" },
  filler: { sign: "" },
};

// Spelled out per side: Tailwind reads class names from the source text.
const REVEAL_ON_HOVER: Record<DiffSideName, string> = {
  original: "in-[tr:has([data-side=original]:hover)]:opacity-100",
  modified: "in-[tr:has([data-side=modified]:hover)]:opacity-100",
};

/** Shiki writes inline styles as a `prop:value;…` string; React wants an object. */
function parseStyle(style: unknown): React.CSSProperties | undefined {
  if (typeof style !== "string" || !style) return undefined;
  const entries = style
    .split(";")
    .map((declaration) => declaration.split(/:(.*)/s))
    .filter(([property, value]) => property && value)
    .map(([property, value]) => [property.trim(), value.trim()]);
  return Object.fromEntries(entries) as React.CSSProperties;
}

/** Render what is inside a `.line` element: token spans, and the spans wrapping changed characters. */
function renderNode(node: DiffLineNode, key: number): React.ReactNode {
  if (node.type === "text") return node.value;
  const style = parseStyle(node.properties?.style);
  return (
    <span key={key} className={cn(classesOf(node), style && TOKEN_TEXT)} style={style}>
      {node.children?.map(renderNode)}
    </span>
  );
}

/** A line as it is drawn: what consumers are told about it, and its highlighted content. */
interface DrawnLine extends CodeDiffLine {
  node: DiffLineNode;
}

interface LineSlots {
  renderLineActions?: (line: CodeDiffLine) => React.ReactNode;
  renderLineEndActions?: (line: CodeDiffLine) => React.ReactNode;
  lineActionsVisibility: "hover" | "always";
  renderLineAnnotation?: (line: CodeDiffLine) => React.ReactNode;
}

/** What a render prop is told about a line: everything but the viewer's own hast node. */
const describeLine = ({ side, lineNumber, kind, text }: DrawnLine): CodeDiffLine => ({
  side,
  lineNumber,
  kind,
  text,
});

interface LineCellsProps {
  /** The line to show, or `undefined` where this side has no line on the row. */
  line: DrawnLine | undefined;
  /** Which side's hover reveals the actions. */
  side: DiffSideName;
  /** Line numbers to print, one cell each. Pass none to hide the number column. */
  numbers: Array<number | undefined>;
  wordWrap: boolean;
  slots: LineSlots;
  className?: string;
}

interface ActionsCellProps {
  slot: "code-diff-line-actions" | "code-diff-line-end-actions";
  line: DrawnLine | undefined;
  side: DiffSideName;
  render: (line: CodeDiffLine) => React.ReactNode;
  visibility: "hover" | "always";
  className?: string;
}

/** A cell holding a consumer's controls for one line, at either end of it. */
function ActionsCell({ slot, line, side, render, visibility, className }: ActionsCellProps) {
  return (
    <td data-slot={slot} data-side={side} className={cn("p-0 align-top font-sans", className)}>
      {line && (
        <div
          className={cn(
            "flex h-5 items-center justify-center",
            visibility === "hover" && [
              "opacity-0 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100",
              "[@media(hover:none)]:opacity-100",
              REVEAL_ON_HOVER[side],
            ],
          )}
        >
          {render(describeLine(line))}
        </div>
      )}
    </td>
  );
}

/** The cells of one line: its number(s), its actions, its `+` / `-` marker, its code and its end actions. */
function LineCells({ line, side, numbers, wordWrap, slots, className }: LineCellsProps) {
  const kind: CellKind = line?.kind ?? "filler";
  const tint = CELL_TINT[kind];
  const { renderLineActions, renderLineEndActions, lineActionsVisibility } = slots;
  return (
    <>
      {numbers.map((number, index) => (
        <td
          // The cells of one line are positional and never reorder.
          key={index === 0 ? "first" : "second"}
          data-slot="code-diff-line-number"
          data-side={side}
          className={cn(
            "px-[1ch] text-right align-top whitespace-nowrap tabular-nums select-none",
            SUBTLE_TEXT,
            tint,
            index === 0 && className,
          )}
        >
          {number === undefined ? null : number + 1}
        </td>
      ))}
      {renderLineActions && (
        <ActionsCell
          slot="code-diff-line-actions"
          line={line}
          side={side}
          render={renderLineActions}
          visibility={lineActionsVisibility}
          className={tint}
        />
      )}
      <td
        data-slot="code-diff-marker"
        data-side={side}
        className={cn(
          "text-center align-top select-none",
          MARKER[kind].className,
          tint,
          numbers.length === 0 && !renderLineActions && className,
        )}
      >
        {MARKER[kind].sign}
      </td>
      <td
        data-slot="code-diff-line"
        data-side={side}
        data-diff={kind}
        className={cn(
          "pr-4 align-top",
          wordWrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "whitespace-pre",
          tint,
        )}
      >
        {line?.node.children?.map(renderNode)}
      </td>
      {renderLineEndActions && (
        <ActionsCell
          slot="code-diff-line-end-actions"
          line={line}
          side={side}
          render={renderLineEndActions}
          visibility={lineActionsVisibility}
          className={cn("pr-1", tint)}
        />
      )}
    </>
  );
}

/** What a diff was computed from. */
interface DiffInputs {
  original: string;
  modified: string;
  language: string;
  ignoreTrimWhitespace: boolean;
}

interface DiffContent extends HighlightedDiff {
  diff: TextDiff;
  /** The props this content shows, to tell when it no longer shows the current ones. */
  inputs: DiffInputs;
}

const isContentOf = (content: DiffContent, inputs: DiffInputs) =>
  content.inputs.original === inputs.original &&
  content.inputs.modified === inputs.modified &&
  content.inputs.language === inputs.language &&
  content.inputs.ignoreTrimWhitespace === inputs.ignoreTrimWhitespace;

/** Stands in for a line render prop while the diff on screen is out of date: its column stays, empty. */
const renderNothing = () => null;

/** The line at `index` of one side, or `undefined` where a row has no line on that side. */
function drawnLine(content: DiffContent, side: DiffSideName, index: number | undefined): DrawnLine | undefined {
  const node = index === undefined ? undefined : content[side][index];
  if (index === undefined || !node) return undefined;
  return { side, lineNumber: index + 1, kind: lineKindOf(node), text: content.diff[side].lines[index], node };
}

/** Keeps the first line, and any line focused or scrolled to, clear of a floating toolbar. */
const BELOW_TOOLBAR = "scroll-pt-(--toolbar-scroll-pad) pt-(--toolbar-body-pad)";

const isFold = (row: DiffRow | DiffFold): row is DiffFold => "hidden" in row;

// A line takes focus only when the fold above it has just opened (see `useFoldFocus`).
const ROW_FOCUS_RING =
  "focus:outline-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid";

/** Where a fold sits in the diff. One that is both first and last has lines on neither side. */
function foldPosition(index: number, rowCount: number): "top" | "middle" | "bottom" {
  if (rowCount === 1) return "middle";
  if (index === 0) return "top";
  return index === rowCount - 1 ? "bottom" : "middle";
}

const defaultExpandUnchangedLabel = (hiddenLineCount: number) => `Show ${hiddenLineCount} unchanged lines`;

const defaultChangeSummaryLabel = (addedLineCount: number, removedLineCount: number) =>
  `${addedLineCount} added, ${removedLineCount} removed`;

const NO_REVEALS: Readonly<Record<string, FoldReveal>> = {};

/** A fold's reveal after one press of an expand button. */
function expandFold(reveal: FoldReveal = { top: 0, bottom: 0 }, direction: FoldDirection): FoldReveal {
  if (direction === "all") return { top: Number.POSITIVE_INFINITY, bottom: 0 };
  // Expanding down continues the code above the fold; expanding up, the code below it.
  return direction === "down"
    ? { ...reveal, top: reveal.top + FOLD_EXPAND_STEP }
    : { ...reveal, bottom: reveal.bottom + FOLD_EXPAND_STEP };
}

/**
 * Whether the element behind the returned ref overflows. The diff scrolls
 * inside the viewer, so a keyboard user must be able to reach it; a diff that
 * fits is not worth a tab stop.
 */
function useIsScrollable(isMounted: boolean) {
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const [isScrollable, setIsScrollable] = React.useState(false);
  React.useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const measure = () =>
      setIsScrollable(
        scroller.scrollHeight > scroller.clientHeight + 1 || scroller.scrollWidth > scroller.clientWidth + 1,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    return () => observer.disconnect();
  }, [isMounted]);
  return [scrollerRef, isScrollable] as const;
}

interface DiffToolbarProps {
  filename: React.ReactNode;
  actions: React.ReactNode;
  variant: ToolbarVariant;
  label: string | undefined;
  /** The diff to sum up, once it is worked out for the current texts. */
  diff: TextDiff | undefined;
  changeSummaryLabel: (addedLineCount: number, removedLineCount: number) => string;
}

/** The viewer's header: the file, what the diff amounts to, and the consumer's controls. */
function DiffToolbar({ filename, actions, variant, label, diff, changeSummaryLabel }: DiffToolbarProps) {
  return (
    <Toolbar
      data-slot="code-diff-toolbar"
      variant={variant}
      aria-label={label ?? (typeof filename === "string" ? filename : "Diff")}
    >
      <ToolbarMain>
        {filename != null && <ToolbarTitle>{filename}</ToolbarTitle>}
        {diff && (
          <ToolbarSummary>
            {changeSummaryLabel(diff.modified.changedLines.length, diff.original.changedLines.length)}
          </ToolbarSummary>
        )}
        {actions != null && <ToolbarActions>{actions}</ToolbarActions>}
      </ToolbarMain>
    </Toolbar>
  );
}

/** A column heading that only assistive technology reads. */
function ColumnHeading({ label, span }: { label: string; span: number }) {
  return (
    <th scope="col" colSpan={span} className="p-0 font-normal">
      <span className="sr-only">{label}</span>
    </th>
  );
}

interface AnnotationRowProps {
  /** One entry per side shown: the side an annotation belongs to, and its content if it has any. */
  cells: Array<{ side: DiffSideName; content: React.ReactNode }>;
  /** Line-number columns each side starts with, which an annotation stays clear of. */
  numberColumns: number;
  /** Columns the annotation spans: the line's actions, marker and code. */
  contentColumns: number;
}

/** The row under a line that holds its annotation, starting where the line's actions and code do. */
function AnnotationRow({ cells, numberColumns, contentColumns }: AnnotationRowProps) {
  return (
    <tr data-slot="code-diff-annotation">
      {cells.map(({ side, content }, index) => {
        const divider = index > 0 && "border-l";
        return (
          <React.Fragment key={side}>
            {numberColumns > 0 && <td colSpan={numberColumns} className={cn("border-y p-0", divider)} />}
            <td
              colSpan={contentColumns}
              data-side={side}
              className={cn("border-y p-0 align-top font-sans whitespace-normal", numberColumns === 0 && divider)}
            >
              {content}
            </td>
          </React.Fragment>
        );
      })}
    </tr>
  );
}

interface DiffLineRowsProps {
  /** The line on each side of the row. `unified` rows carry one line, as `modified` when unchanged. */
  original: DrawnLine | undefined;
  modified: DrawnLine | undefined;
  row: DiffRow;
  isSplit: boolean;
  lineNumbers: boolean;
  wordWrap: boolean;
  /** Columns one side spans, for an annotation under it. */
  sideColumns: number;
  slots: LineSlots;
}

/** One row of the diff, and the row of annotations under it when a line has one. */
function DiffLineRows({
  original,
  modified,
  row,
  isSplit,
  lineNumbers,
  wordWrap,
  sideColumns,
  slots,
}: DiffLineRowsProps) {
  // `split` draws both sides; `unified` draws the one line the row carries.
  const sides: Array<{ side: DiffSideName; line: DrawnLine | undefined; numbers: Array<number | undefined> }> = isSplit
    ? [
        { side: "original", line: original, numbers: [row.original] },
        { side: "modified", line: modified, numbers: [row.modified] },
      ]
    : [{ side: modified ? "modified" : "original", line: modified ?? original, numbers: [row.original, row.modified] }];
  const annotations = sides.map(({ side, line }) => ({
    side,
    content: line ? slots.renderLineAnnotation?.(describeLine(line)) : null,
  }));
  const hasAnnotation = annotations.some(({ content }) => content != null && content !== false);
  const numberColumns = lineNumbers ? sides[0].numbers.length : 0;

  return (
    <>
      <tr data-slot="code-diff-row" className={cn("h-5", ROW_FOCUS_RING)}>
        {sides.map(({ side, line, numbers }, index) => (
          <LineCells
            key={side}
            line={line}
            side={side}
            numbers={lineNumbers ? numbers : []}
            wordWrap={wordWrap}
            slots={slots}
            className={index > 0 ? "border-l" : undefined}
          />
        ))}
      </tr>
      {hasAnnotation && (
        <AnnotationRow cells={annotations} numberColumns={numberColumns} contentColumns={sideColumns - numberColumns} />
      )}
    </>
  );
}

type FoldDirection = "up" | "down" | "all";

/**
 * Where keyboard focus was when an expand button was pressed: the fold's row
 * and its place among the table's rows. If the press removes the button, focus
 * is put back from these (see {@link useFoldFocus}).
 */
interface FoldFocus {
  button: HTMLButtonElement;
  foldRow: HTMLTableRowElement;
  body: HTMLElement;
  index: number;
}

/**
 * Keeps keyboard focus in the diff when pressing an expand button removes that
 * button, which would otherwise drop focus to `<body>` and send the next Tab
 * back to the top of the page. Focus moves to the button the fold still has
 * ("Expand down" and "Expand up" give way to "Show N unchanged lines"), or,
 * once the fold has opened completely, to the first line it revealed. A press
 * that leaves its button in place, or one made without focusing it, moves
 * nothing.
 */
function useFoldFocus(rows: unknown) {
  const pending = React.useRef<FoldFocus | null>(null);
  React.useLayoutEffect(() => {
    const focus = pending.current;
    pending.current = null;
    if (!focus || focus.button.isConnected) return;
    if (focus.foldRow.isConnected) {
      focus.foldRow.querySelector("button")?.focus();
      return;
    }
    // The revealed lines took the fold row's place, so the first of them is where it was.
    const revealed = focus.body.children[focus.index];
    if (!(revealed instanceof HTMLElement)) return;
    revealed.tabIndex = -1;
    revealed.focus();
  }, [rows]);
  return React.useCallback((button: HTMLButtonElement) => {
    const foldRow = button.closest("tr");
    const body = foldRow?.parentElement;
    if (!foldRow || !body || document.activeElement !== button) return;
    pending.current = { button, foldRow, body, index: [...body.children].indexOf(foldRow) };
  }, []);
}

interface FoldLabels {
  expandUnchangedLabel: (hiddenLineCount: number) => string;
  expandUpLabel: string;
  expandDownLabel: string;
}

const FOLD_BUTTON = cn(
  "flex w-10 flex-1 items-center justify-center outline-none",
  SUBTLE_TEXT,
  "hover:bg-primary hover:[color:var(--primary-foreground)]",
  "focus-visible:bg-primary focus-visible:[color:var(--primary-foreground)]",
);

/**
 * The buttons a fold offers. A short run, or one with no lines on either side,
 * opens in one go. A longer one opens a step at a time towards the lines it
 * hides: up from the code below it, down from the code above it, or both when
 * it sits between two changes.
 */
function foldButtons(position: "top" | "middle" | "bottom", hiddenCount: number, labels: FoldLabels) {
  const up = { direction: "up", label: labels.expandUpLabel, Icon: ArrowUpFromLineIcon } as const;
  const down = { direction: "down", label: labels.expandDownLabel, Icon: ArrowDownFromLineIcon } as const;
  if (hiddenCount <= FOLD_EXPAND_STEP) {
    const all = {
      direction: "all",
      label: labels.expandUnchangedLabel(hiddenCount),
      Icon: UnfoldVerticalIcon,
    } as const;
    return [all];
  }
  if (position === "top") return [up];
  return position === "bottom" ? [down] : [down, up];
}

interface FoldRowProps {
  fold: DiffFold;
  /** Hunk header of the lines shown after the fold, if any follow. */
  header: string | undefined;
  position: "top" | "middle" | "bottom";
  columns: number;
  labels: FoldLabels;
  onExpand: (direction: FoldDirection, button: HTMLButtonElement) => void;
}

/** A folded run of unchanged lines: expand buttons in the gutter and the next hunk's header. */
function FoldRow({ fold, header, position, columns, labels, onExpand }: FoldRowProps) {
  return (
    <tr data-slot="code-diff-fold">
      <td colSpan={columns} className={cn("p-0", FOLD_SURFACE)}>
        <div className="flex items-stretch">
          <div className={cn("flex shrink-0 flex-col", FOLD_GUTTER)}>
            {foldButtons(position, fold.hidden.length, labels).map(({ direction, label, Icon }) => (
              <button
                key={direction}
                type="button"
                aria-label={label}
                title={label}
                className={cn(FOLD_BUTTON, "min-h-5")}
                onClick={(event) => onExpand(direction, event.currentTarget)}
              >
                <Icon aria-hidden className="size-3.5" />
              </button>
            ))}
          </div>
          {header && (
            <span
              data-slot="code-diff-hunk-header"
              className={cn("flex min-h-6 items-center px-3 select-none", SUBTLE_TEXT)}
            >
              {header}
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}

interface DiffTableProps {
  content: DiffContent;
  rows: Array<DiffRow | DiffFold>;
  isSplit: boolean;
  lineNumbers: boolean;
  wordWrap: boolean;
  originalLabel: string;
  modifiedLabel: string;
  foldLabels: FoldLabels;
  onExpandFold: (key: string, direction: FoldDirection, button: HTMLButtonElement) => void;
  slots: LineSlots;
}

/** The diff itself: one table row per line, or per pair of lines in `split` mode. */
function DiffTable({
  content,
  rows,
  isSplit,
  lineNumbers,
  wordWrap,
  originalLabel,
  modifiedLabel,
  foldLabels,
  onExpandFold,
  slots,
}: DiffTableProps) {
  const numberColumns = isSplit ? 1 : 2;
  const hasActions = slots.renderLineActions !== undefined;
  const hasEndActions = slots.renderLineEndActions !== undefined;
  const sideColumns = (lineNumbers ? numberColumns : 0) + (hasActions ? 1 : 0) + 2 + (hasEndActions ? 1 : 0);
  const lineCount = Math.max(content.diff.original.lines.length, content.diff.modified.lines.length);
  const numberWidth = `${String(lineCount).length + 2}ch`;
  // Without wrapping, the code columns take the room that is left and grow with their longest line.
  const codeWidth = isSplit ? "50%" : "100%";

  const sideCols = (
    <>
      {lineNumbers && <col style={{ width: numberWidth }} />}
      {lineNumbers && !isSplit && <col style={{ width: numberWidth }} />}
      {hasActions && <col style={{ width: "1.75rem" }} />}
      <col style={{ width: "3ch" }} />
      <col style={wordWrap ? undefined : { width: codeWidth }} />
      {hasEndActions && <col style={{ width: "1.75rem" }} />}
    </>
  );

  return (
    <table
      className={cn(
        "w-full border-separate border-spacing-0 font-mono text-xs leading-5 text-[var(--shiki-fg)]",
        wordWrap && "table-fixed",
      )}
    >
      <colgroup>
        {sideCols}
        {isSplit && sideCols}
      </colgroup>
      {isSplit && (
        <thead>
          <tr>
            <ColumnHeading label={originalLabel} span={sideColumns} />
            <ColumnHeading label={modifiedLabel} span={sideColumns} />
          </tr>
        </thead>
      )}
      {!isSplit && lineNumbers && (
        // Unified text is a mix of both sides; the labels say which numbering is which.
        <thead>
          <tr>
            <ColumnHeading label={originalLabel} span={1} />
            <ColumnHeading label={modifiedLabel} span={1} />
            <td colSpan={sideColumns - 2} className="p-0" />
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((row, index) =>
          isFold(row) ? (
            <FoldRow
              key={`fold-${row.key}`}
              fold={row}
              header={hunkHeaderAfter(rows, index)}
              position={foldPosition(index, rows.length)}
              columns={isSplit ? sideColumns * 2 : sideColumns}
              labels={foldLabels}
              onExpand={(direction, button) => onExpandFold(row.key, direction, button)}
            />
          ) : (
            <DiffLineRows
              key={`${row.original ?? ""}:${row.modified ?? ""}`}
              // In `unified` an unchanged row is drawn once, from the modified text.
              original={isSplit || row.changed ? drawnLine(content, "original", row.original) : undefined}
              modified={drawnLine(content, "modified", row.modified)}
              row={row}
              isSplit={isSplit}
              lineNumbers={lineNumbers}
              wordWrap={wordWrap}
              sideColumns={sideColumns}
              slots={slots}
            />
          ),
        )}
      </tbody>
    </table>
  );
}

/**
 * Read-only diff of two texts, highlighted with Shiki: side-by-side or unified,
 * with line numbers, `+` / `-` markers, changed characters emphasised inside a
 * changed line, and optional folding of unchanged regions.
 *
 * The diff is plain DOM, a table, styled from the kit's tokens in CSS:
 * `--diff-added*` / `--diff-removed*` for the tints, `--card` and
 * `--foreground` for the surface and the `--shiki-*` tokens for syntax. Dark
 * mode and token overrides on any ancestor therefore apply without JavaScript,
 * and each viewer on a page can be themed on its own.
 *
 * `filename` or `actions` adds the kit's shared toolbar, which also counts the
 * changed lines. By default it floats over the diff, which scrolls under it.
 *
 * `renderLineActions`, `renderLineEndActions` and `renderLineAnnotation` put
 * your own components on a line: controls in its gutter and at its right-hand
 * end, and content in a row beneath it. The viewer
 * keeps no state for them; which lines have a comment box open is yours.
 *
 * The viewer has no editor behind it: no find widget or minimap, every line is
 * in the DOM, and in `split` mode the two sides scroll together.
 *
 * It is meant for texts of up to about 2,000 lines a side. Longer ones still
 * render, but slowly: 5,000 lines take several seconds to appear. Texts that
 * differ in more than 2,000 lines are not lined up line by line: the lines
 * they start and end with in common stay unchanged, everything between shows
 * as one removed block and one added block, and the root carries `data-coarse`.
 */
function CodeDiff({
  original,
  modified,
  language = "plaintext",
  mode = "split",
  maxHeight,
  lineNumbers = true,
  wordWrap = false,
  collapseUnchanged = false,
  ignoreTrimWhitespace = false,
  filename,
  actions,
  toolbar = "floating",
  toolbarLabel,
  changeSummaryLabel = defaultChangeSummaryLabel,
  originalLabel = "Original",
  modifiedLabel = "Modified",
  loadingLabel = "Loading diff…",
  scrollRegionLabel = "Diff, scrollable",
  expandUnchangedLabel = defaultExpandUnchangedLabel,
  expandUpLabel = "Expand up",
  expandDownLabel = "Expand down",
  renderLineActions,
  renderLineEndActions,
  lineActionsVisibility = "hover",
  renderLineAnnotation,
  className,
  style,
  ...props
}: CodeDiffProps) {
  const [content, setContent] = React.useState<DiffContent | null>(null);
  const [revealedFolds, setRevealedFolds] = React.useState(NO_REVEALS);

  React.useEffect(() => {
    let stale = false;
    const diff = diffTexts(original, modified, ignoreTrimWhitespace);
    const load = async () => {
      const highlighted = await highlightDiff(diff, language);
      if (stale) return;
      setContent({ diff, inputs: { original, modified, language, ignoreTrimWhitespace }, ...highlighted });
      setRevealedFolds(NO_REVEALS);
    };
    void load();
    return () => {
      stale = true;
    };
  }, [original, modified, ignoreTrimWhitespace, language]);

  const rows = React.useMemo(() => {
    if (!content) return [];
    const all = toDiffRows(content.diff.hunks, mode);
    return collapseUnchanged ? revealFoldedRows(foldUnchangedRows(all), revealedFolds) : all;
  }, [content, mode, collapseUnchanged, revealedFolds]);

  const rememberFoldFocus = useFoldFocus(rows);

  // After the texts change, the previous diff stays on screen until the new one is highlighted,
  // which keeps the viewer's height and scroll position. It is then somebody else's diff: the
  // viewer is busy, dimmed, and does not hand its lines to the render props.
  const isCurrent = content !== null && isContentOf(content, { original, modified, language, ignoreTrimWhitespace });
  const slots: LineSlots = isCurrent
    ? { renderLineActions, renderLineEndActions, lineActionsVisibility, renderLineAnnotation }
    : {
        renderLineActions: renderLineActions && renderNothing,
        renderLineEndActions: renderLineEndActions && renderNothing,
        lineActionsVisibility,
      };

  const [scrollerRef, isScrollable] = useIsScrollable(content !== null);
  // `group`, not `region`: `region` is a landmark, and two viewers on a page would share its name.
  const scrollRegionProps = isScrollable ? { tabIndex: 0, role: "group", "aria-label": scrollRegionLabel } : undefined;

  const hasToolbar = filename != null || actions != null;

  return (
    <div
      data-slot="code-diff"
      data-toolbar={hasToolbar ? toolbar : undefined}
      data-mode={mode}
      data-state={isCurrent ? "ready" : "loading"}
      data-coarse={content?.diff.coarse ? "" : undefined}
      aria-busy={!isCurrent}
      className={cn("relative flex flex-col overflow-hidden rounded-lg border bg-card text-sm", className)}
      style={{ ...(hasToolbar && toolbarBodyVars({ variant: toolbar })), maxHeight, ...style }}
      {...props}
    >
      {hasToolbar && (
        <DiffToolbar
          filename={filename}
          actions={actions}
          variant={toolbar}
          label={toolbarLabel}
          diff={isCurrent ? content.diff : undefined}
          changeSummaryLabel={changeSummaryLabel}
        />
      )}
      {content ? (
        <div
          ref={scrollerRef}
          data-slot="code-diff-scroller"
          className={cn(
            "relative min-h-0 flex-1 overflow-auto",
            hasToolbar && BELOW_TOOLBAR,
            !isCurrent && "opacity-60",
            isScrollable && "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          )}
          {...scrollRegionProps}
        >
          <DiffTable
            content={content}
            rows={rows}
            isSplit={mode === "split"}
            lineNumbers={lineNumbers}
            wordWrap={wordWrap}
            originalLabel={originalLabel}
            modifiedLabel={modifiedLabel}
            foldLabels={{ expandUnchangedLabel, expandUpLabel, expandDownLabel }}
            onExpandFold={(key, direction, button) => {
              rememberFoldFocus(button);
              setRevealedFolds((revealed) => ({ ...revealed, [key]: expandFold(revealed[key], direction) }));
            }}
            slots={slots}
          />
        </div>
      ) : (
        <div className={cn(hasToolbar && BELOW_TOOLBAR)}>
          <div className="flex items-center justify-center px-3 py-6 text-muted-foreground">{loadingLabel}</div>
        </div>
      )}
    </div>
  );
}

/** React 18 wrapper for {@link CodeDiff}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeDiffWithRef = withRef("CodeDiff", CodeDiff);

export { CodeDiffWithRef as CodeDiff };
