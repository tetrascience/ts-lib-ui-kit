import { useControllableState } from "@radix-ui/react-use-controllable-state";
import {
  BracesIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CopyIcon,
  ListTreeIcon,
  RouteIcon,
  SearchIcon,
} from "lucide-react";
import * as React from "react";

import {
  ROOT_ID,
  buildJsonTree,
  getAncestorIds,
  getExpandAllIds,
  getExpandableIds,
  searchJsonTree,
  toClipboardValue,
  toJsonPath,
} from "./json-model";
import { JsonCodeView } from "./JsonCodeView";
import { JsonTreeView } from "./JsonTreeView";
import { DEFAULT_JSON_VIEWER_LABELS, JsonViewContext } from "./shared";

import type { JsonNode, JsonTree } from "./json-model";
import type { JsonViewState, JsonViewerLabels, ResolvedJsonViewerLabels } from "./shared";
import type { ToolbarVariant } from "@/components/ui/toolbar";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Toolbar, ToolbarActions, ToolbarMain, toolbarBodyVars } from "@/components/ui/toolbar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

export type JsonViewerView = "tree" | "code";

export type JsonViewerProps = Omit<React.ComponentProps<"div">, "children" | "defaultValue"> & {
  /** The parsed JSON value to display. */
  value: unknown;
  /** Which rendering is shown (controlled). */
  view?: JsonViewerView;
  /** Initial rendering (uncontrolled). */
  defaultView?: JsonViewerView;
  onViewChange?: (view: JsonViewerView) => void;
  /** Hides the Tree / Code switch, for a viewer pinned to one rendering. */
  hideViewSwitch?: boolean;
  /**
   * Where the toolbar sits: `floating` (default) is a glass card the document
   * scrolls under, `attached` a strip above it, for a viewer beside a `CodeBlock`.
   */
  toolbar?: ToolbarVariant;
  /** Containers shallower than this start expanded. */
  defaultExpandedDepth?: number;
  /** Overrides for the user-facing strings. */
  labels?: JsonViewerLabels;
};

/** How many matches have their ancestors opened as you type; next/previous opens the rest on demand. */
const AUTO_REVEAL_MATCHES = 200;
const STATUS_TIMEOUT_MS = 2000;

/** Merges overrides onto the defaults, treating an explicit `undefined` (a missing i18n key) as absent. */
function resolveLabels(overrides: JsonViewerLabels | undefined): ResolvedJsonViewerLabels {
  const defined = Object.fromEntries(Object.entries(overrides ?? {}).filter(([, value]) => value !== undefined));
  return { ...DEFAULT_JSON_VIEWER_LABELS, ...defined };
}

function initialExpansion(tree: JsonTree, depth: number) {
  return new Set(getExpandableIds(tree, depth));
}

async function writeClipboard(text: string) {
  if (!globalThis.navigator?.clipboard?.writeText) return false;
  try {
    await globalThis.navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** `--selected-foreground` is under AA on the floating toolbar's glass, so the pressed view keeps `--foreground`. */
const VIEW_ITEM_CLASS = "gap-1.5 px-2 aria-checked:text-foreground data-[state=on]:text-foreground";
/** In a narrow viewer the view switch shows icons alone, so the toolbar stays on one line; the names stay for assistive tech. */
const VIEW_NAME_CLASS = "sr-only @min-[480px]/json-viewer:not-sr-only";

/** While a narrow viewer is searched, expand / collapse all give their room to the match count and its buttons. */
const MAKE_ROOM_FOR_MATCHES_CLASS = "@max-[479px]/json-viewer:hidden";

function ToolbarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Read-only viewer for a JSON value: a foldable, searchable document with
 * copy-value and copy-path, in two interchangeable renderings.
 *
 * - **Tree** is the kit's `Tree` skinned as code. It inherits the WAI-ARIA tree
 *   keyboard model and renders only what is expanded.
 * - **Code** is the pretty-printed source in a foldable `CodeBlock`, with line
 *   numbers.
 *
 * Expansion, selection and search are shared, so switching keeps your place.
 * Give the root a height (`className="h-96"`) and the body scrolls inside it.
 */
function JsonViewer({
  value,
  view: viewProp,
  defaultView = "tree",
  onViewChange,
  hideViewSwitch = false,
  toolbar = "floating",
  defaultExpandedDepth = 2,
  labels: labelsProp,
  className,
  ...props
}: JsonViewerProps) {
  const labels = React.useMemo(() => resolveLabels(labelsProp), [labelsProp]);
  const tree = React.useMemo(() => buildJsonTree(value), [value]);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const statusTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  const [view = "tree", setView] = useControllableState<JsonViewerView>({
    prop: viewProp,
    defaultProp: defaultView,
    onChange: onViewChange,
  });
  const [expandedIds, setExpandedIds] = React.useState(() => initialExpansion(tree, defaultExpandedDepth));
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [matches, setMatches] = React.useState<string[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [status, setStatus] = React.useState("");
  const [copied, setCopied] = React.useState(false);

  // A new document starts from a clean slate. Reset during render, keyed on the tree, rather than
  // in an effect, so no frame is painted with the previous document's expansion.
  const [renderedTree, setRenderedTree] = React.useState(tree);
  if (renderedTree !== tree) {
    setRenderedTree(tree);
    setExpandedIds(initialExpansion(tree, defaultExpandedDepth));
    setSelectedId(null);
    setQuery("");
    setMatches([]);
    setActiveIndex(0);
  }

  React.useEffect(() => () => clearTimeout(statusTimer.current), []);

  const announce = React.useCallback((message: string) => {
    setStatus(message);
    clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(""), STATUS_TIMEOUT_MS);
  }, []);

  const reveal = React.useCallback(
    (ids: readonly string[]) => {
      setExpandedIds((current) => {
        const next = new Set(current);
        for (const id of ids) for (const ancestorId of getAncestorIds(tree, id)) next.add(ancestorId);
        return next;
      });
    },
    [tree],
  );

  const activeMatchId = matches[activeIndex] ?? null;

  // Brings the active match on screen once its ancestors have rendered. The code view has no
  // node rows to find and scrolls to the matching line itself.
  React.useEffect(() => {
    if (!activeMatchId) return;
    bodyRef.current
      ?.querySelector<HTMLElement>(`[data-json-node-id="${CSS.escape(activeMatchId)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeMatchId, view]);

  const handleQueryChange = (next: string) => {
    const found = searchJsonTree(tree, next);
    setQuery(next);
    setMatches(found);
    setActiveIndex(0);
    reveal(found.slice(0, AUTO_REVEAL_MATCHES));
  };

  const stepMatch = (offset: number) => {
    if (matches.length === 0) return;
    const nextIndex = (activeIndex + offset + matches.length) % matches.length;
    setActiveIndex(nextIndex);
    setSelectedId(matches[nextIndex]);
    reveal([matches[nextIndex]]);
  };

  const handleExpandAll = () => {
    const { ids, depth, complete } = getExpandAllIds(tree);
    setExpandedIds(new Set(ids));
    if (!complete) announce(labels.expandedToDepth(depth));
  };

  // The root stays open: collapsing to a single `{…}` row leaves nothing to navigate.
  const handleCollapseAll = () => setExpandedIds(new Set([ROOT_ID]));

  const copyValue = React.useCallback(
    async (node: JsonNode) => {
      if (await writeClipboard(toClipboardValue(node))) announce(labels.copiedValue);
    },
    [announce, labels],
  );
  const copyPath = React.useCallback(
    async (node: JsonNode) => {
      if (await writeClipboard(toJsonPath(node.path))) announce(labels.copiedPath);
    },
    [announce, labels],
  );
  const handleCopyJson = async () => {
    if (!(await writeClipboard(JSON.stringify(value, null, 2)))) return;
    announce(labels.copiedJson);
    setCopied(true);
    setTimeout(() => setCopied(false), STATUS_TIMEOUT_MS);
  };

  const matchIds = React.useMemo(() => new Set(matches), [matches]);
  const viewState = React.useMemo<JsonViewState>(
    () => ({
      tree,
      expandedIds,
      onExpandedChange: setExpandedIds,
      selectedId,
      onSelect: setSelectedId,
      query: query.trim(),
      matchIds,
      activeMatchId,
      labels,
      onCopyValue: (node) => void copyValue(node),
      onCopyPath: (node) => void copyPath(node),
    }),
    [tree, expandedIds, selectedId, query, matchIds, activeMatchId, labels, copyValue, copyPath],
  );

  const selectedNode = selectedId ? tree.byId.get(selectedId) : undefined;
  const hasQuery = query.trim().length > 0;
  let matchSummary = "";
  if (hasQuery) {
    matchSummary = matches.length > 0 ? labels.matchCount(activeIndex + 1, matches.length) : labels.noMatches;
  }

  return (
    <TooltipProvider delayDuration={400}>
      <div
        data-slot="json-viewer"
        data-view={view}
        data-toolbar={toolbar}
        className={cn(
          "@container/json-viewer text-foreground relative flex min-h-0 w-full flex-col overflow-hidden rounded-lg border bg-[var(--shiki-bg)]",
          className,
        )}
        {...props}
      >
        <Toolbar data-slot="json-viewer-toolbar" variant={toolbar} aria-label={labels.toolbarLabel}>
          <ToolbarMain>
            <InputGroup size="sm" className="bg-background -my-1 -ml-1 max-w-64 min-w-24 flex-1">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                value={query}
                aria-label={labels.searchLabel}
                placeholder={labels.searchPlaceholder}
                onChange={(event) => handleQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  stepMatch(event.shiftKey ? -1 : 1);
                }}
                className="[&::-webkit-search-cancel-button]:appearance-none"
              />
              {hasQuery ? (
                <InputGroupAddon align="inline-end" className="gap-0.5">
                  <span
                    data-slot="json-viewer-match-count"
                    aria-live="polite"
                    className="text-foreground px-1 text-xs font-normal whitespace-nowrap tabular-nums"
                  >
                    {matchSummary}
                  </span>
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={labels.previousMatch}
                    disabled={matches.length === 0}
                    onClick={() => stepMatch(-1)}
                  >
                    <ChevronUpIcon />
                  </InputGroupButton>
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={labels.nextMatch}
                    disabled={matches.length === 0}
                    onClick={() => stepMatch(1)}
                  >
                    <ChevronDownIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>

            <ToolbarActions>
              {hideViewSwitch ? null : (
                <>
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={view}
                    aria-label={labels.viewLabel}
                    onValueChange={(next) => {
                      if (next === "tree" || next === "code") setView(next);
                    }}
                  >
                    <ToggleGroupItem value="tree" className={VIEW_ITEM_CLASS}>
                      <ListTreeIcon />
                      <span className={VIEW_NAME_CLASS}>{labels.treeView}</span>
                    </ToggleGroupItem>
                    <ToggleGroupItem value="code" className={VIEW_ITEM_CLASS}>
                      <BracesIcon />
                      <span className={VIEW_NAME_CLASS}>{labels.codeView}</span>
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <Separator
                    orientation="vertical"
                    className={cn("h-5 data-vertical:self-center", hasQuery && MAKE_ROOM_FOR_MATCHES_CLASS)}
                  />
                </>
              )}
              <div className={cn("flex items-center gap-2", hasQuery && MAKE_ROOM_FOR_MATCHES_CLASS)}>
                <ToolbarButton label={labels.expandAll} onClick={handleExpandAll}>
                  <ChevronsUpDownIcon />
                </ToolbarButton>
                <ToolbarButton label={labels.collapseAll} onClick={handleCollapseAll}>
                  <ChevronsDownUpIcon />
                </ToolbarButton>
              </div>
              <ToolbarButton label={labels.copyJson} onClick={() => void handleCopyJson()}>
                {copied ? <CheckIcon /> : <CopyIcon />}
              </ToolbarButton>
            </ToolbarActions>
          </ToolbarMain>
        </Toolbar>

        <div
          ref={bodyRef}
          data-slot="json-viewer-body"
          style={toolbarBodyVars({ variant: toolbar })}
          className={cn(
            "min-h-0 flex-1",
            // The code view scrolls inside its `CodeBlock`, which takes the same padding.
            view === "code"
              ? "overflow-hidden"
              : "scroll-pt-(--toolbar-scroll-pad) overflow-auto pt-(--toolbar-body-pad)",
          )}
        >
          <JsonViewContext.Provider value={viewState}>
            {view === "code" ? <JsonCodeView /> : <JsonTreeView />}
          </JsonViewContext.Provider>
        </div>

        <div
          data-slot="json-viewer-footer"
          className="bg-muted/50 text-muted-foreground flex h-7 shrink-0 items-center gap-2 border-t pr-1 pl-2.5 text-xs"
        >
          {selectedNode ? (
            <>
              <code data-slot="json-viewer-path" className="text-foreground min-w-0 truncate font-mono">
                {toJsonPath(selectedNode.path)}
              </code>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={labels.copyPath}
                    onClick={() => void copyPath(selectedNode)}
                  >
                    <RouteIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{labels.copyPath}</TooltipContent>
              </Tooltip>
            </>
          ) : (
            <span className="truncate">{labels.noSelection}</span>
          )}
          <span data-slot="json-viewer-status" role="status" className="ml-auto pr-1.5 whitespace-nowrap">
            {status}
          </span>
        </div>
      </div>
    </TooltipProvider>
  );
}

/** React 18 wrapper for {@link JsonViewer}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const JsonViewerWithRef = withRef("JsonViewer", JsonViewer);

export { JsonViewerWithRef as JsonViewer };
