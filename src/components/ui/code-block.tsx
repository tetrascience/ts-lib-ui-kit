import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { CheckIcon, ChevronRightIcon, ChevronsDownUpIcon, ChevronsUpDownIcon, CopyIcon } from "lucide-react";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import type { ComponentProps, CSSProperties, ReactNode } from "react";
import type { BundledLanguage, ThemedToken } from "shiki";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { withRef } from "@/lib/react18-compat";
import { getCodeBlockHighlighter } from "@/lib/shiki";
import { cn } from "@/lib/utils";

// Shiki uses bitflags for font styles: 1=italic, 2=bold, 4=underline
// oxlint-disable-next-line eslint(no-bitwise)
const isItalic = (fontStyle: number | undefined) => fontStyle && fontStyle & 1;
// oxlint-disable-next-line eslint(no-bitwise)
const isBold = (fontStyle: number | undefined) => fontStyle && fontStyle & 2;
const isUnderline = (fontStyle: number | undefined) =>
  // oxlint-disable-next-line eslint(no-bitwise)
  fontStyle && fontStyle & 4;

// Transform tokens to include pre-computed keys to avoid noArrayIndexKey lint
interface KeyedToken {
  token: ThemedToken;
  key: string;
}
interface KeyedLine {
  tokens: KeyedToken[];
  key: string;
}

const addKeysToTokens = (lines: ThemedToken[][]): KeyedLine[] =>
  lines.map((line, lineIdx) => ({
    key: `line-${lineIdx}`,
    tokens: line.map((token, tokenIdx) => ({
      key: `line-${lineIdx}-${tokenIdx}`,
      token,
    })),
  }));

// Token rendering component
const TokenSpan = ({ token }: { token: ThemedToken }) => (
  <span
    className="dark:!bg-[var(--shiki-dark-bg)] dark:!text-[var(--shiki-dark)]"
    style={
      {
        backgroundColor: token.bgColor,
        color: token.color,
        fontStyle: isItalic(token.fontStyle) ? "italic" : undefined,
        fontWeight: isBold(token.fontStyle) ? "bold" : undefined,
        textDecoration: isUnderline(token.fontStyle) ? "underline" : undefined,
        ...token.htmlStyle,
      } as CSSProperties
    }
  >
    {token.content}
  </span>
);

// Line number styles using CSS counters
const LINE_NUMBER_CLASSES = cn(
  "block",
  "before:content-[counter(line)]",
  "before:inline-block",
  "before:[counter-increment:line]",
  "before:w-8",
  "before:mr-4",
  "before:text-right",
  "before:text-muted-foreground/50",
  "before:font-mono",
  "before:select-none",
);

// Line rendering component
const LineSpan = ({ keyedLine, showLineNumbers }: { keyedLine: KeyedLine; showLineNumbers: boolean }) => (
  <span className={showLineNumbers ? LINE_NUMBER_CLASSES : "block"}>
    {keyedLine.tokens.length === 0
      ? "\n"
      : keyedLine.tokens.map(({ token, key }) => <TokenSpan key={key} token={token} />)}
  </span>
);

// Types
type CodeBlockProps = ComponentProps<"div"> &
  CodeBlockLineOptions & {
    code: string;
    language: BundledLanguage;
    showLineNumbers?: boolean;
    /**
     * Adds a fold control to every line that opens an indented block. Ranges come from
     * indentation, so this works for any language but expects formatted code.
     */
    foldable?: boolean;
    /** Line numbers (1-based) of the folded blocks' first lines (controlled). */
    foldedLines?: ReadonlySet<number>;
    /** Initially folded lines (uncontrolled). */
    defaultFoldedLines?: ReadonlySet<number>;
    onFoldedLinesChange?: (foldedLines: Set<number>) => void;
  };

/** Per-line presentation shared by `CodeBlock` and a hand-placed `CodeBlockContent`. */
interface CodeBlockLineOptions {
  /** Line numbers (1-based) drawn with a highlighted background. */
  highlightLines?: readonly number[];
  /** Marks every case-insensitive occurrence of this text. */
  highlightText?: string;
  /** Accessible name of the control that folds the block starting at `line`. */
  foldLineLabel?: (line: number) => string;
  /** Accessible name of the control that unfolds the block starting at `line`. */
  unfoldLineLabel?: (line: number) => string;
}

/** A foldable block. Line numbers are 1-based. */
export interface CodeFoldRange {
  /** The line that opens the block and stays visible when it is folded. */
  start: number;
  /** The last line of the block's body. */
  end: number;
  /** The closing-bracket line right after the body, if there is one; it joins the folded line. */
  close: number | null;
  /** How many blocks enclose this one. */
  depth: number;
}

interface CodeBlockFoldState {
  ranges: CodeFoldRange[];
  foldedLines: ReadonlySet<number>;
  setFoldedLines: (foldedLines: Set<number>) => void;
}

interface TokenizedCode {
  tokens: ThemedToken[][];
  fg: string;
  bg: string;
}

interface CodeBlockContextType {
  code: string;
  /** Present only while the enclosing `CodeBlock` is `foldable`. */
  fold?: CodeBlockFoldState;
}

// Context
const CodeBlockContext = createContext<CodeBlockContextType>({
  code: "",
});

// Maps every github-light/github-dark token color onto a --shiki-* CSS
// variable backed by the design-token palette (defined in index.tailwind.css
// for :root and .dark), so code colors follow the active theme and meet
// WCAG AA contrast on --shiki-bg in both modes.
const SHIKI_COLOR_REPLACEMENTS: Record<string, Record<string, string>> = {
  "github-light": {
    "#24292e": "var(--shiki-fg)",
    "#6a737d": "var(--shiki-comment)",
    "#586069": "var(--shiki-comment)",
    "#d73a49": "var(--shiki-keyword)",
    "#b31d28": "var(--shiki-keyword)",
    "#005cc5": "var(--shiki-constant)",
    "#6f42c1": "var(--shiki-entity)",
    "#22863a": "var(--shiki-tag)",
    "#032f62": "var(--shiki-string)",
    "#e36209": "var(--shiki-variable)",
  },
  "github-dark": {
    "#e1e4e8": "var(--shiki-fg)",
    "#6a737d": "var(--shiki-comment)",
    "#d1d5da": "var(--shiki-comment)",
    "#f97583": "var(--shiki-keyword)",
    "#fdaeb7": "var(--shiki-keyword)",
    "#79b8ff": "var(--shiki-constant)",
    "#b392f0": "var(--shiki-entity)",
    "#85e89d": "var(--shiki-tag)",
    "#9ecbff": "var(--shiki-string)",
    "#dbedff": "var(--shiki-string)",
    "#ffab70": "var(--shiki-variable)",
  },
};

// Token cache
const tokensCache = new Map<string, TokenizedCode>();

// Subscribers for async token updates
const subscribers = new Map<string, Set<(result: TokenizedCode) => void>>();

// Keyed on the whole text. A digest of the length plus the first and last hundred characters
// collides for documents that differ only in the middle (two records with different ids), and a
// collision renders the other document's tokens, text included.
const getTokensCacheKey = (code: string, language: BundledLanguage) => `${language}:${code}`;

// Create raw tokens for immediate display while highlighting loads
const createRawTokens = (code: string): TokenizedCode => ({
  bg: "transparent",
  fg: "inherit",
  tokens: code.split("\n").map((line) =>
    line === ""
      ? []
      : [
          {
            color: "inherit",
            content: line,
          } as ThemedToken,
        ],
  ),
});

// Synchronous highlight with callback for async results
export const highlightCode = (
  code: string,
  language: BundledLanguage,
  // oxlint-disable-next-line eslint-plugin-promise(prefer-await-to-callbacks)
  callback?: (result: TokenizedCode) => void,
): TokenizedCode | null => {
  const tokensCacheKey = getTokensCacheKey(code, language);

  // Return cached result if available
  const cached = tokensCache.get(tokensCacheKey);
  if (cached) {
    return cached;
  }

  // Subscribe callback if provided
  if (callback) {
    if (!subscribers.has(tokensCacheKey)) {
      subscribers.set(tokensCacheKey, new Set());
    }
    subscribers.get(tokensCacheKey)?.add(callback);
  }

  // Start highlighting in background - fire-and-forget async pattern.
  // The shared slim highlighter (SW-2007) loads shiki/core, the grammar, and
  // the themes through dynamic imports; unsupported languages fall back to
  // plaintext via the resolved `lang`.
  getCodeBlockHighlighter(language)
    // oxlint-disable-next-line eslint-plugin-promise(prefer-await-to-then)
    .then(({ highlighter, lang }) => {
      const result = highlighter.codeToTokens(code, {
        colorReplacements: SHIKI_COLOR_REPLACEMENTS,
        lang,
        themes: {
          dark: "github-dark",
          light: "github-light",
        },
      });

      const tokenized: TokenizedCode = {
        bg: result.bg ?? "transparent",
        fg: result.fg ?? "inherit",
        tokens: result.tokens,
      };

      // Cache the result
      tokensCache.set(tokensCacheKey, tokenized);

      // Notify all subscribers
      const subs = subscribers.get(tokensCacheKey);
      if (subs) {
        for (const sub of subs) {
          sub(tokenized);
        }
        subscribers.delete(tokensCacheKey);
      }
    })
    // oxlint-disable-next-line eslint-plugin-promise(prefer-await-to-then), eslint-plugin-promise(prefer-await-to-callbacks)
    .catch((error) => {
      console.error("Failed to highlight code:", error);
      subscribers.delete(tokensCacheKey);
    });

  return null;
};

const CodeBlockBody = memo(
  ({
    tokenized,
    showLineNumbers,
    className,
  }: {
    tokenized: TokenizedCode;
    showLineNumbers: boolean;
    className?: string;
  }) => {
    const keyedLines = useMemo(() => addKeysToTokens(tokenized.tokens), [tokenized.tokens]);

    return (
      <pre
        className={cn(
          // Shiki's dual-theme codeToTokens() returns "transparent"/"inherit"
          // for the top-level bg/fg in multi-theme mode — the real per-theme
          // colors only exist per-token (read via CSS vars in TokenSpan).
          // --shiki-bg/--shiki-fg re-resolve under .dark, so no dark: variant
          // is needed here.
          "!bg-[var(--shiki-bg)] !text-[var(--shiki-fg)] m-0 p-4 text-sm",
          className,
        )}
      >
        <code className={cn("font-mono text-sm", showLineNumbers && "[counter-increment:line_0] [counter-reset:line]")}>
          {keyedLines.map((keyedLine) => (
            <LineSpan key={keyedLine.key} keyedLine={keyedLine} showLineNumbers={showLineNumbers} />
          ))}
        </code>
      </pre>
    );
  },
  (prevProps, nextProps) =>
    prevProps.tokenized === nextProps.tokenized &&
    prevProps.showLineNumbers === nextProps.showLineNumbers &&
    prevProps.className === nextProps.className,
);

CodeBlockBody.displayName = "CodeBlockBody";

/* -------------------------------------------------------------------------------------------------
 * Folding
 * -----------------------------------------------------------------------------------------------*/

const CLOSING_BRACKET = /^[\])}]/;

/**
 * Foldable blocks of `code`, derived from indentation the way an editor does without a language
 * server: a line opens a block when the lines after it are indented further. Blank lines belong to
 * the block they sit in. Works for any language; minified or unindented code simply has no ranges.
 */
export function getCodeFoldRanges(code: string): CodeFoldRange[] {
  const lines = code.split("\n");
  const ranges: CodeFoldRange[] = [];
  const open: { start: number; indent: number; depth: number }[] = [];
  let lastContentLine = 0;

  const closeBlocks = (indent: number, line: number, text: string) => {
    while (open.length > 0 && open[open.length - 1].indent >= indent) {
      const block = open.pop();
      if (!block || lastContentLine <= block.start) continue;
      const closes = block.indent === indent && CLOSING_BRACKET.test(text);
      ranges.push({ start: block.start, end: lastContentLine, close: closes ? line : null, depth: block.depth });
    }
  };

  for (const [index, raw] of lines.entries()) {
    const text = raw.trimStart();
    if (text === "") continue;
    const indent = raw.length - text.length;
    closeBlocks(indent, index + 1, text);
    open.push({ start: index + 1, indent, depth: open.length });
    lastContentLine = index + 1;
  }
  closeBlocks(-1, lines.length + 1, "");

  return ranges.sort((a, b) => a.start - b.start);
}

/**
 * The lines "fold all" folds. When one block wraps the whole document (the root object of a JSON
 * file) it stays open and everything inside it folds; otherwise every top-level block folds.
 */
export function getFoldAllLines(ranges: readonly CodeFoldRange[]): Set<number> {
  const roots = ranges.filter((range) => range.depth === 0);
  const nested = ranges.filter((range) => range.depth === 1);
  const targets = roots.length === 1 && nested.length > 0 ? nested : roots;
  return new Set(targets.map((range) => range.start));
}

const defaultFoldLineLabel = (line: number) => `Fold line ${line}`;
const defaultUnfoldLineLabel = (line: number) => `Unfold line ${line}`;

/** Start/end offsets of every case-insensitive occurrence of `query` in `text`. */
const findTextRanges = (text: string, query: string): [number, number][] => {
  const needle = query.toLowerCase();
  if (!needle) return [];
  const haystack = text.toLowerCase();
  const found: [number, number][] = [];
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    found.push([from, from + needle.length]);
    from = haystack.indexOf(needle, from + needle.length);
  }
  return found;
};

/** Drops a line's leading whitespace, for the closing bracket appended to a folded line. */
const trimLeadingWhitespace = (tokens: ThemedToken[]): ThemedToken[] => {
  const first = tokens.findIndex((token) => token.content.trim() !== "");
  if (first === -1) return [];
  const [head, ...rest] = tokens.slice(first);
  return [{ ...head, content: head.content.trimStart() }, ...rest];
};

/** A line's tokens, split wherever a highlighted occurrence starts or ends so a hit can span tokens. */
const LineTokens = ({ tokens, highlightText }: { tokens: ThemedToken[]; highlightText: string }) => {
  const hits = findTextRanges(tokens.map((token) => token.content).join(""), highlightText);
  if (hits.length === 0) {
    let offset = 0;
    return tokens.map((token) => {
      const key = offset;
      offset += token.content.length;
      return <TokenSpan key={key} token={token} />;
    });
  }

  const parts: ReactNode[] = [];
  let tokenStart = 0;
  for (const token of tokens) {
    const tokenEnd = tokenStart + token.content.length;
    let cursor = tokenStart;
    const slice = (from: number, to: number) => token.content.slice(from - tokenStart, to - tokenStart);
    for (const [start, end] of hits) {
      if (end <= cursor || start >= tokenEnd) continue;
      const hitStart = Math.max(start, cursor);
      const hitEnd = Math.min(end, tokenEnd);
      if (hitStart > cursor) {
        parts.push(<TokenSpan key={cursor} token={{ ...token, content: slice(cursor, hitStart) }} />);
      }
      parts.push(
        <span
          key={hitStart}
          data-slot="code-block-match"
          className="bg-selected text-selected-foreground ring-selected-border rounded-[3px] ring-1"
        >
          {slice(hitStart, hitEnd)}
        </span>,
      );
      cursor = hitEnd;
    }
    if (cursor < tokenEnd) {
      parts.push(<TokenSpan key={cursor} token={{ ...token, content: slice(cursor, tokenEnd) }} />);
    }
    tokenStart = tokenEnd;
  }
  return parts;
};

interface CodeBlockRichBodyProps extends CodeBlockLineOptions {
  tokenized: TokenizedCode;
  showLineNumbers: boolean;
  fold: CodeBlockFoldState | undefined;
}

/**
 * The body used when lines need more than text: fold controls, highlighted lines or highlighted
 * occurrences. Each line is its own row with a sticky gutter, and folded lines are simply not
 * rendered. The plain `CodeBlockBody` stays the default path, untouched.
 */
const CodeBlockRichBody = ({
  tokenized,
  showLineNumbers,
  fold,
  highlightLines,
  highlightText = "",
  foldLineLabel = defaultFoldLineLabel,
  unfoldLineLabel = defaultUnfoldLineLabel,
}: CodeBlockRichBodyProps) => {
  const lines = tokenized.tokens;
  const highlighted = useMemo(() => new Set(highlightLines), [highlightLines]);
  const rangeByStart = useMemo(
    () => new Map((fold?.ranges ?? []).map((range) => [range.start, range])),
    [fold?.ranges],
  );

  // Folding is a skip: a folded opener jumps past its body, and past its closing line when that
  // line has been joined onto it.
  const rows = useMemo(() => {
    const visible: { line: number; range: CodeFoldRange | undefined; folded: boolean }[] = [];
    for (let line = 1; line <= lines.length; line += 1) {
      const range = rangeByStart.get(line);
      const folded = range !== undefined && (fold?.foldedLines.has(line) ?? false);
      visible.push({ line, range, folded });
      if (range && folded) line = range.close ?? range.end;
    }
    return visible;
  }, [lines.length, rangeByStart, fold?.foldedLines]);

  const toggle = (line: number) => {
    if (!fold) return;
    const next = new Set(fold.foldedLines);
    if (next.has(line)) next.delete(line);
    else next.add(line);
    fold.setFoldedLines(next);
  };

  const numberWidth = `${Math.max(String(lines.length).length, 2)}ch`;

  return (
    <pre className="!bg-[var(--shiki-bg)] !text-[var(--shiki-fg)] m-0 py-4 text-sm">
      <code className="block w-max min-w-full font-mono text-sm">
        {rows.map(({ line, range, folded }) => {
          const closeTokens = folded && range?.close ? trimLeadingWhitespace(lines[range.close - 1] ?? []) : [];
          return (
            <span
              key={line}
              data-slot="code-block-line"
              data-line={line}
              data-highlighted={highlighted.has(line) || undefined}
              className={cn("flex min-h-5 w-full bg-[var(--shiki-bg)]", highlighted.has(line) && "bg-accent")}
            >
              {/* Sticky, on the row's own background, so numbers and fold controls stay put while a
                  long line scrolls sideways underneath them. */}
              <span className="sticky left-0 z-10 flex shrink-0 items-center bg-inherit pr-2 pl-4 select-none">
                {showLineNumbers ? (
                  <span
                    data-slot="code-block-line-number"
                    aria-hidden="true"
                    style={{ width: numberWidth }}
                    // Real text, unlike the plain body's `::before` counters, so it has to meet AA contrast:
                    // the comment token colour does, on `--shiki-bg`, in both themes.
                    className="text-right text-[var(--shiki-comment)] tabular-nums"
                  >
                    {line}
                  </span>
                ) : null}
                {fold && range ? (
                  <button
                    type="button"
                    data-slot="code-block-fold"
                    aria-expanded={!folded}
                    aria-label={(folded ? unfoldLineLabel : foldLineLabel)(line)}
                    onClick={() => toggle(line)}
                    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring ml-1 flex size-5 items-center justify-center rounded-sm outline-none focus-visible:ring-1"
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3.5 transition-transform motion-reduce:transition-none",
                        !folded && "rotate-90",
                      )}
                    />
                  </button>
                ) : null}
                {fold && !range ? <span className="ml-1 size-5" /> : null}
              </span>
              <span className="flex-1 pr-4 whitespace-pre">
                <LineTokens tokens={lines[line - 1] ?? []} highlightText={highlightText} />
                {folded ? (
                  <>
                    {/* A pointer shortcut for the fold control beside the line number, which is the
                        one a keyboard or screen reader uses. */}
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      data-slot="code-block-folded"
                      onClick={() => toggle(line)}
                      className="bg-muted text-muted-foreground hover:text-foreground mx-1 inline-flex h-4 items-center rounded-sm px-1 align-middle text-[11px] leading-none"
                    >
                      …
                    </button>
                    <LineTokens tokens={closeTokens} highlightText="" />
                  </>
                ) : null}
              </span>
            </span>
          );
        })}
      </code>
    </pre>
  );
};

const CodeBlockContainer = ({ className, language, style, ...props }: ComponentProps<"div"> & { language: string }) => (
  <div
    className={cn("group relative w-full overflow-hidden rounded-md border bg-background text-foreground", className)}
    data-language={language}
    style={{
      containIntrinsicSize: "auto 200px",
      contentVisibility: "auto",
      ...style,
    }}
    {...props}
  />
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockContainerWithRef = withRef("CodeBlockContainer", CodeBlockContainer);
export { CodeBlockContainerWithRef as CodeBlockContainer };

const CodeBlockHeader = ({ children, className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn(
      "flex items-center justify-between border-b bg-muted/80 px-3 py-2 text-muted-foreground text-xs",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockHeaderWithRef = withRef("CodeBlockHeader", CodeBlockHeader);
export { CodeBlockHeaderWithRef as CodeBlockHeader };

const CodeBlockTitle = ({ children, className, ...props }: ComponentProps<"div">) => (
  <div className={cn("flex items-center gap-2", className)} {...props}>
    {children}
  </div>
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockTitleWithRef = withRef("CodeBlockTitle", CodeBlockTitle);
export { CodeBlockTitleWithRef as CodeBlockTitle };

const CodeBlockFilename = ({ children, className, ...props }: ComponentProps<"span">) => (
  <span className={cn("font-mono", className)} {...props}>
    {children}
  </span>
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockFilenameWithRef = withRef("CodeBlockFilename", CodeBlockFilename);
export { CodeBlockFilenameWithRef as CodeBlockFilename };

const CodeBlockActions = ({ children, className, ...props }: ComponentProps<"div">) => (
  <div className={cn("-my-1 -mr-1 flex items-center gap-2", className)} {...props}>
    {children}
  </div>
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockActionsWithRef = withRef("CodeBlockActions", CodeBlockActions);
export { CodeBlockActionsWithRef as CodeBlockActions };

export const CodeBlockContent = ({
  code,
  language,
  showLineNumbers = false,
  highlightLines,
  highlightText,
  foldLineLabel,
  unfoldLineLabel,
}: CodeBlockLineOptions & {
  code: string;
  language: BundledLanguage;
  showLineNumbers?: boolean;
}) => {
  const { fold } = useContext(CodeBlockContext);
  const rich = fold !== undefined || Boolean(highlightText) || (highlightLines?.length ?? 0) > 0;

  // Memoized raw tokens for immediate display
  const rawTokens = useMemo(() => createRawTokens(code), [code]);

  // Synchronous cache lookup — avoids setState in effect for cached results
  const syncTokens = useMemo(() => highlightCode(code, language) ?? rawTokens, [code, language, rawTokens]);

  // Async highlighting result (populated after shiki loads)
  const [asyncTokens, setAsyncTokens] = useState<TokenizedCode | null>(null);
  const asyncKeyRef = useRef({ code, language });

  // Invalidate stale async tokens synchronously during render
  if (asyncKeyRef.current.code !== code || asyncKeyRef.current.language !== language) {
    asyncKeyRef.current = { code, language };
    setAsyncTokens(null);
  }

  useEffect(() => {
    let cancelled = false;

    highlightCode(code, language, (result) => {
      if (!cancelled) {
        setAsyncTokens(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [code, language]);

  const tokenized = asyncTokens ?? syncTokens;

  return (
    <div className="relative overflow-auto" tabIndex={0}>
      {rich ? (
        <CodeBlockRichBody
          fold={fold}
          foldLineLabel={foldLineLabel}
          highlightLines={highlightLines}
          highlightText={highlightText}
          showLineNumbers={showLineNumbers}
          tokenized={tokenized}
          unfoldLineLabel={unfoldLineLabel}
        />
      ) : (
        <CodeBlockBody showLineNumbers={showLineNumbers} tokenized={tokenized} />
      )}
    </div>
  );
};

const NO_FOLDED_LINES: ReadonlySet<number> = new Set();

const CodeBlock = ({
  code,
  language,
  showLineNumbers = false,
  foldable = false,
  foldedLines: foldedLinesProp,
  defaultFoldedLines,
  onFoldedLinesChange,
  highlightLines,
  highlightText,
  foldLineLabel,
  unfoldLineLabel,
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const [foldedLines = NO_FOLDED_LINES, setFoldedLines] = useControllableState<ReadonlySet<number>>({
    prop: foldedLinesProp,
    defaultProp: defaultFoldedLines ?? NO_FOLDED_LINES,
    onChange: (next) => onFoldedLinesChange?.(new Set(next)),
  });
  const ranges = useMemo(() => (foldable ? getCodeFoldRanges(code) : []), [foldable, code]);
  const contextValue = useMemo<CodeBlockContextType>(
    () => ({ code, fold: foldable ? { ranges, foldedLines, setFoldedLines } : undefined }),
    [code, foldable, ranges, foldedLines, setFoldedLines],
  );

  return (
    <CodeBlockContext.Provider value={contextValue}>
      <CodeBlockContainerWithRef className={className} language={language} {...props}>
        {children}
        <CodeBlockContent
          code={code}
          foldLineLabel={foldLineLabel}
          highlightLines={highlightLines}
          highlightText={highlightText}
          language={language}
          showLineNumbers={showLineNumbers}
          unfoldLineLabel={unfoldLineLabel}
        />
      </CodeBlockContainerWithRef>
    </CodeBlockContext.Provider>
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockWithRef = withRef("CodeBlock", CodeBlock);
export { CodeBlockWithRef as CodeBlock };

export type CodeBlockCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

const CodeBlockCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: CodeBlockCopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);
  const timeoutRef = useRef<number>(0);
  const { code } = useContext(CodeBlockContext);

  const copyToClipboard = useCallback(async () => {
    if (typeof window === "undefined" || !navigator?.clipboard?.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      if (!isCopied) {
        await navigator.clipboard.writeText(code);
        setIsCopied(true);
        onCopy?.();
        timeoutRef.current = window.setTimeout(() => setIsCopied(false), timeout);
      }
    } catch (error) {
      onError?.(error as Error);
    }
  }, [code, onCopy, onError, timeout, isCopied]);

  useEffect(
    () => () => {
      window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      aria-label="Copy code"
      className={cn("shrink-0", className)}
      onClick={copyToClipboard}
      size="icon"
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockCopyButtonWithRef = withRef("CodeBlockCopyButton", CodeBlockCopyButton);
export { CodeBlockCopyButtonWithRef as CodeBlockCopyButton };

export type CodeBlockFoldButtonProps = ComponentProps<typeof Button> & {
  /** Accessible name while there is something left to fold. */
  foldAllLabel?: string;
  /** Accessible name once everything is folded. */
  unfoldAllLabel?: string;
};

/**
 * Header action for a `foldable` code block: folds every block, or unfolds them all once they are.
 * Renders nothing outside a foldable `CodeBlock`.
 */
const CodeBlockFoldButton = ({
  foldAllLabel = "Fold all",
  unfoldAllLabel = "Unfold all",
  children,
  className,
  onClick,
  ...props
}: CodeBlockFoldButtonProps) => {
  const { fold } = useContext(CodeBlockContext);
  const targets = useMemo(() => getFoldAllLines(fold?.ranges ?? []), [fold?.ranges]);
  if (!fold || targets.size === 0) return null;

  const allFolded = [...targets].every((line) => fold.foldedLines.has(line));
  const Icon = allFolded ? ChevronsUpDownIcon : ChevronsDownUpIcon;

  return (
    <Button
      aria-label={allFolded ? unfoldAllLabel : foldAllLabel}
      className={cn("shrink-0", className)}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) fold.setFoldedLines(allFolded ? new Set() : targets);
      }}
      size="icon"
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockFoldButtonWithRef = withRef("CodeBlockFoldButton", CodeBlockFoldButton);
export { CodeBlockFoldButtonWithRef as CodeBlockFoldButton };

export type CodeBlockLanguageSelectorProps = ComponentProps<typeof Select>;

export const CodeBlockLanguageSelector = (props: CodeBlockLanguageSelectorProps) => <Select {...props} />;

export type CodeBlockLanguageSelectorTriggerProps = ComponentProps<typeof SelectTrigger>;

const CodeBlockLanguageSelectorTrigger = ({ className, ...props }: CodeBlockLanguageSelectorTriggerProps) => (
  <SelectTrigger
    aria-label="Select language"
    className={cn("h-7 border-none bg-transparent px-2 text-xs shadow-none", className)}
    size="sm"
    {...props}
  />
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockLanguageSelectorTriggerWithRef = withRef(
  "CodeBlockLanguageSelectorTrigger",
  CodeBlockLanguageSelectorTrigger,
);
export { CodeBlockLanguageSelectorTriggerWithRef as CodeBlockLanguageSelectorTrigger };

export type CodeBlockLanguageSelectorValueProps = ComponentProps<typeof SelectValue>;

const CodeBlockLanguageSelectorValue = (props: CodeBlockLanguageSelectorValueProps) => <SelectValue {...props} />;

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockLanguageSelectorValueWithRef = withRef("CodeBlockLanguageSelectorValue", CodeBlockLanguageSelectorValue);
export { CodeBlockLanguageSelectorValueWithRef as CodeBlockLanguageSelectorValue };

export type CodeBlockLanguageSelectorContentProps = ComponentProps<typeof SelectContent>;

const CodeBlockLanguageSelectorContent = ({ align = "end", ...props }: CodeBlockLanguageSelectorContentProps) => (
  <SelectContent align={align} {...props} />
);

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockLanguageSelectorContentWithRef = withRef(
  "CodeBlockLanguageSelectorContent",
  CodeBlockLanguageSelectorContent,
);
export { CodeBlockLanguageSelectorContentWithRef as CodeBlockLanguageSelectorContent };

export type CodeBlockLanguageSelectorItemProps = ComponentProps<typeof SelectItem>;

const CodeBlockLanguageSelectorItem = (props: CodeBlockLanguageSelectorItemProps) => <SelectItem {...props} />;

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const CodeBlockLanguageSelectorItemWithRef = withRef("CodeBlockLanguageSelectorItem", CodeBlockLanguageSelectorItem);
export { CodeBlockLanguageSelectorItemWithRef as CodeBlockLanguageSelectorItem };
