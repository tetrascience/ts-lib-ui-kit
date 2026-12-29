import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronRightIcon } from "lucide-react";
import * as React from "react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

import { useComposedRefs } from "@/lib/compose-refs";
import { isElementOfType, withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------------------------------
 * Contexts
 *
 * The tree is intentionally headless about *data*: it never fetches, never owns a node array, and
 * derives every ARIA attribute from where a `TreeItem` sits in the React tree. Four contexts carry
 * that positional information down:
 *
 *   TreeContext       — per-tree state (expansion, selection, roving focus) and the key handler
 *   TreeLevelContext  — the current depth; `Tree` seeds 1, each `TreeItemGroup` increments
 *   TreeIndexContext  — `aria-posinset` / `aria-setsize`, injected by whichever container renders
 *                       the item (`Tree` for roots, `TreeItemGroup` for children)
 *   TreeItemContext   — the nearest enclosing item, read by `TreeItemLabel` / `TreeItemGroup`
 * -----------------------------------------------------------------------------------------------*/

type TreeContextValue = {
  expandedIds: Set<string>;
  setExpanded: (id: string, expanded: boolean) => void;
  /** Expands several nodes in one state update — what `*` needs for a whole sibling set. */
  expandIds: (ids: string[]) => void;
  selectedId: string | null;
  /**
   * The one activation path: selection, optional expansion and `onActivate`, shared by `Enter` and
   * by clicking a node so the two never diverge.
   */
  activateItem: (id: string, hasChildren: boolean, expanded: boolean) => void;
  focusedId: string | null;
  setFocusedId: (id: string) => void;
  /**
   * Where `Tab` enters the tree before any node has been focused, when the default (the selected
   * node, else the first root) is not currently rendered. `null` means the default stands.
   */
  entryId: string | null;
  expandOnSelect: boolean;
  guides: TreeGuides;
  /** Attached to each `TreeItem` rather than to the tree root, so the node is its own key target. */
  onItemKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
};

const TreeContext = React.createContext<TreeContextValue | null>(null);

/**
 * The typeahead highlight to show: the lower-cased query, and whether the buffer has lapsed and the
 * highlight is fading out. `null` once the fade has finished. Its own context, apart from
 * `TreeContext`, so a keystroke (and the two timer-driven fade updates after it) re-renders only the
 * labels that draw the highlight, not every `TreeItem` with its ARIA wiring.
 */
const TreeTypeaheadContext = React.createContext<TypeaheadMatch | null>(null);

function useTreeContext(component: string) {
  const context = React.useContext(TreeContext);
  if (!context) {
    throw new Error(`\`${component}\` must be rendered inside a \`Tree\`.`);
  }
  return context;
}

const TreeLevelContext = React.createContext(1);

type TreeIndexContextValue = {
  posinset: number;
  setsize: number;
  /**
   * Position of the last sibling that is itself a branch, or 0 if none are. Connectors only join a
   * folder to its subfolders, so this is where the trunk has to stop — running it to the last child
   * would leave it dangling past any trailing leaf rows.
   */
  lastBranchPos: number;
};

const TreeIndexContext = React.createContext<TreeIndexContextValue>({
  posinset: 1,
  setsize: 1,
  lastBranchPos: 0,
});

type TreeItemContextValue = {
  id: string;
  labelId: string;
  level: number;
  expanded: boolean;
  hasChildren: boolean;
  selected: boolean;
  disabled: boolean;
  /**
   * Parent levels whose trunk passes through this row. The row draws one vertical segment per
   * entry, so a trunk survives crossing an expanded branch's descendant rows.
   */
  trunkLevels: readonly number[];
  toggle: () => void;
  select: () => void;
};

const TreeItemContext = React.createContext<TreeItemContextValue | null>(null);

/** Stable empty set, so inheriting "no trunks" doesn't remake the item context every render. */
const NO_TRUNKS: readonly number[] = [];

function useTreeItemContext(component: string) {
  const context = React.useContext(TreeItemContext);
  if (!context) {
    throw new Error(`\`${component}\` must be rendered inside a \`TreeItem\`.`);
  }
  return context;
}

/**
 * Reads the item's position among its siblings and whether it is currently expanded. Exposed for
 * consumers composing their own row content (badges, action buttons, counts) inside a `TreeItem`.
 */
function useTreeItem() {
  return useTreeItemContext("useTreeItem");
}

/* -------------------------------------------------------------------------------------------------
 * Sibling indexing
 *
 * `aria-setsize` / `aria-posinset` need sibling counts, which only the container knows. Rather than
 * a mount-order registry (two render passes, StrictMode-sensitive, wrong under conditional
 * rendering) each container walks its own children and wraps them in an index provider. Purely
 * positional, so it is correct on the first render and under SSR.
 *
 * Every valid element counts as a sibling for indexing, *except* the kit's two placeholders,
 * `TreeEmpty` and `TreeLoadMore`: a consumer routinely wraps `TreeItem` in their own component (a
 * row that also wires up drag-and-drop, say), and that wrapper still needs a real posinset/setsize,
 * so indexing can't be gated on the element's `type` being `TreeItem` literally — the placeholders
 * opt out instead, explicitly, by identity (SW-2542). Any other non-item child is still counted, so
 * placeholder content belongs inside one of the two.
 * -----------------------------------------------------------------------------------------------*/

function isPlaceholder(child: React.ReactElement) {
  return isElementOfType(child, TreeEmpty) || isElementOfType(child, TreeLoadMore);
}

function useIndexedTreeChildren(children: React.ReactNode) {
  return React.useMemo(() => {
    const array = React.Children.toArray(children);
    const elements = array.filter(
      (child): child is React.ReactElement => React.isValidElement(child) && !isPlaceholder(child),
    );
    const setsize = elements.length;

    // Which siblings are branches is read off `hasChildren` in the element's own props. A child
    // wrapped in a consumer's own component reads as a leaf unless that wrapper forwards the prop,
    // which costs a connector rather than breaking anything — the alternative is a mount-order
    // registry, and the whole point of doing this positionally is to stay correct on first render.
    const isBranch = (child: React.ReactElement) => (child.props as TreeItemProps)?.hasChildren === true;
    const lastBranchPos = elements.reduce((last, child, index) => (isBranch(child) ? index + 1 : last), 0);

    let posinset = 0;

    return array.map((child, index) => {
      if (!React.isValidElement(child) || isPlaceholder(child)) return child;
      posinset += 1;
      return (
        <TreeIndexContext.Provider key={child.key ?? index} value={{ posinset, setsize, lastBranchPos }}>
          {child}
        </TreeIndexContext.Provider>
      );
    });
  }, [children]);
}

/* -------------------------------------------------------------------------------------------------
 * Keyboard navigation
 *
 * Visible-node order is read from the DOM instead of a JS registry: collapsed groups are not
 * rendered at all, so `querySelectorAll(ITEM_SELECTOR)` in document order *is* the visible node
 * sequence, and ancestor/descendant lookups are one `closest()` call. This keeps the traversal
 * correct for arbitrary consumer markup between the levels.
 * -----------------------------------------------------------------------------------------------*/

// `[data-tree-item-id]` excludes `TreeEmpty` and `TreeLoadMore`: both carry `role="treeitem"` too
// (so an empty `Tree`/`TreeItemGroup` still satisfies `aria-required-children`), but they are
// placeholders, not nodes — without this, arrow-key traversal would step onto one and, having no id
// to focus, stall there instead of moving past it to the next real item.
const ITEM_SELECTOR = '[role="treeitem"][data-tree-item-id]';

function getVisibleItems(root: HTMLElement | null) {
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
}

const CONTAINER_SELECTOR = '[role="group"], [role="tree"]';

function findItem(root: HTMLElement, id: string) {
  return getVisibleItems(root).find((element) => element.dataset.treeItemId === id);
}

/** The `role="group"` (or the tree itself) that directly contains `item`. */
function getContainer(item: HTMLElement) {
  return item.parentElement?.closest<HTMLElement>(CONTAINER_SELECTOR) ?? null;
}

/** Ids of every treeitem enclosing `item`, outermost first — the trail focus retreats along. */
function getAncestorIds(item: HTMLElement) {
  const ids: string[] = [];
  for (let ancestor = item.parentElement?.closest<HTMLElement>(ITEM_SELECTOR); ancestor; ) {
    if (ancestor.dataset.treeItemId) ids.unshift(ancestor.dataset.treeItemId);
    ancestor = ancestor.parentElement?.closest<HTMLElement>(ITEM_SELECTOR);
  }
  return ids;
}

/** Text content with `aria-hidden` subtrees left out — the part of a label a screen reader reads. */
function getAnnouncedText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement) || node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += getAnnouncedText(child);
  return text;
}

/**
 * The text typeahead matches against: the node's label, resolved through `aria-labelledby` and
 * with hidden descendants dropped, so it is what a screen reader announces — a `trailing` count
 * badge joins in, an `aria-hidden` spinner or icon does not.
 */
function getItemText(item: HTMLElement) {
  const labelId = item.getAttribute("aria-labelledby");
  const label = labelId ? item.ownerDocument.getElementById(labelId) : null;
  return (label ? getAnnouncedText(label) : "").trim().toLowerCase();
}

/**
 * Where the tab stop belongs once `focusedId` may have left the DOM: the node itself if it is still
 * rendered, else its nearest surviving ancestor (collapsing a branch lands on the branch, as the
 * WAI-ARIA pattern asks), else the first visible node.
 */
function resolveFocusTarget(root: HTMLElement, focusedId: string, ancestorIds: readonly string[]) {
  const target = findItem(root, focusedId);
  if (target) return target;
  for (let index = ancestorIds.length - 1; index >= 0; index -= 1) {
    const ancestor = findItem(root, ancestorIds[index]);
    if (ancestor) return ancestor;
  }
  return getVisibleItems(root)[0];
}

function moveFocus(element: HTMLElement | null | undefined, setFocusedId: (id: string) => void) {
  const id = element?.dataset.treeItemId;
  if (!element || !id) return;
  setFocusedId(id);
  element.focus();
}

/** How long the typeahead buffer keeps accumulating characters before it resets. */
const TYPEAHEAD_TIMEOUT_MS = 600;
/**
 * How long the highlight lingers after the buffer lapses before it is removed. Deliberately past the
 * 700ms CSS transition on the pill, so removal never races the end of its own fade.
 */
const TYPEAHEAD_FADE_MS = 800;

type Timer = ReturnType<typeof setTimeout> | undefined;
type TypeaheadState = { buffer: string; timer: Timer; fadeTimer: Timer };
type TypeaheadMatch = { query: string; fading: boolean };

type TreeKeyEvent = {
  event: React.KeyboardEvent<HTMLElement>;
  root: HTMLElement;
  /** The `role="treeitem"` element the key was pressed on. */
  current: HTMLElement;
  id: string;
  hasChildren: boolean;
  expanded: boolean;
  disabled: boolean;
  setExpanded: (id: string, expanded: boolean) => void;
  expandIds: (ids: string[]) => void;
  setFocusedId: (id: string) => void;
  activate: (id: string, hasChildren: boolean, expanded: boolean) => void;
  typeahead: TypeaheadState;
  setTypeaheadMatch: (match: TypeaheadMatch | null) => void;
};

/** Moves focus to `element`, if there is one, and claims the key press. */
function navigateTo({ event, setFocusedId }: TreeKeyEvent, element: HTMLElement | null | undefined) {
  event.preventDefault();
  moveFocus(element, setFocusedId);
}

function stepBy(context: TreeKeyEvent, offset: number) {
  const items = getVisibleItems(context.root);
  navigateTo(context, items[items.indexOf(context.current) + offset]);
}

/**
 * `Space` is deliberately unbound: the WAI-ARIA pattern reserves it for multi-select trees, which
 * are out of scope here but should not be precluded.
 */
const TREE_KEY_HANDLERS: Record<string, (context: TreeKeyEvent) => void> = {
  ArrowDown: (context) => stepBy(context, 1),
  ArrowUp: (context) => stepBy(context, -1),
  ArrowRight: (context) => {
    const { event, current, id, hasChildren, expanded, setExpanded } = context;
    if (hasChildren && !expanded) {
      event.preventDefault();
      setExpanded(id, true);
      return;
    }
    if (expanded) navigateTo(context, current.querySelector<HTMLElement>(ITEM_SELECTOR));
  },
  ArrowLeft: (context) => {
    const { event, current, id, expanded, setExpanded } = context;
    if (expanded) {
      event.preventDefault();
      setExpanded(id, false);
      return;
    }
    navigateTo(context, current.parentElement?.closest<HTMLElement>(ITEM_SELECTOR));
  },
  Home: (context) => navigateTo(context, getVisibleItems(context.root)[0]),
  End: (context) => {
    const items = getVisibleItems(context.root);
    navigateTo(context, items[items.length - 1]);
  },
  Enter: (context) => {
    if (context.disabled) return;
    context.event.preventDefault();
    context.activate(context.id, context.hasChildren, context.expanded);
  },
  /** Expands every collapsed branch among the focused node's siblings, the node itself included. */
  "*": (context) => {
    const { event, root, current, expandIds } = context;
    event.preventDefault();
    const container = getContainer(current) ?? root;
    const ids = getVisibleItems(container)
      .filter((item) => getContainer(item) === container)
      .filter((item) => item.dataset.treeHasChildren === "true" && item.getAttribute("aria-expanded") !== "true")
      .map((item) => item.dataset.treeItemId)
      .filter((id): id is string => Boolean(id));
    if (ids.length) expandIds(ids);
  },
};

/** A printable character: what feeds the typeahead buffer. (Modifiers are screened at dispatch.) */
function isTypeaheadKey(event: React.KeyboardEvent) {
  return event.key.length === 1 && event.key !== " ";
}

/**
 * Focuses the next visible node whose label starts with the characters typed so far. The buffer
 * resets after a pause; repeating one character cycles through the nodes starting with it instead
 * of looking for a label that begins with `"ss"`.
 */
function typeaheadTo(context: TreeKeyEvent) {
  const { event, root, current, typeahead, setTypeaheadMatch } = context;
  // Claimed whether or not anything matches: a letter typed into a tree is never meant for the page.
  event.preventDefault();
  clearTimeout(typeahead.timer);
  clearTimeout(typeahead.fadeTimer);
  typeahead.buffer += event.key.toLowerCase();

  const { buffer } = typeahead;
  const isRepeatedChar = buffer.length > 1 && [...buffer].every((char) => char === buffer[0]);
  const query = isRepeatedChar ? buffer[0] : buffer;
  // Published so every matching label can highlight the typed prefix while the buffer is live. When
  // the buffer lapses the highlight is not yanked away: it lingers, fading, so a glance after the
  // last keystroke still shows what was matched.
  setTypeaheadMatch({ query, fading: false });
  typeahead.timer = setTimeout(() => {
    typeahead.buffer = "";
    setTypeaheadMatch({ query, fading: true });
    typeahead.fadeTimer = setTimeout(() => setTypeaheadMatch(null), TYPEAHEAD_FADE_MS);
  }, TYPEAHEAD_TIMEOUT_MS);

  // Search starts at the node after the current one and wraps, so the current node is only matched
  // as a last resort — that is what makes a repeated letter move on rather than stay put.
  const items = getVisibleItems(root);
  const start = items.indexOf(current);
  for (let offset = 1; offset <= items.length; offset += 1) {
    const candidate = items[(start + offset) % items.length];
    if (getItemText(candidate).startsWith(query)) {
      navigateTo(context, candidate);
      return;
    }
  }
}

/* -------------------------------------------------------------------------------------------------
 * Tree
 * -----------------------------------------------------------------------------------------------*/

type TreeGuides = "none" | "hover" | "always";

type TreeProps = Omit<React.ComponentProps<"div">, "onSelect"> & {
  /** Expanded node ids (controlled). */
  expandedIds?: Set<string>;
  /** Initially expanded node ids (uncontrolled). */
  defaultExpandedIds?: Set<string>;
  onExpandedChange?: (expandedIds: Set<string>) => void;
  /** Selected node id (controlled). Pass `null` for "nothing selected". */
  selectedId?: string | null;
  /** Initially selected node id (uncontrolled). */
  defaultSelectedId?: string | null;
  onSelectedChange?: (selectedId: string) => void;
  /** Fired by `Enter` and by clicking a label — the node's default action. */
  onActivate?: (id: string) => void;
  /** Whether selecting a parent node also toggles its expansion. */
  expandOnSelect?: boolean;
  /**
   * Vertical indent guides joining each level to its parent. `"hover"` reveals them while the
   * pointer is anywhere over the tree, which keeps a dense tree quiet at rest but still lets you
   * trace a deep branch; `"always"` pins them on; `"none"` turns them off.
   */
  guides?: TreeGuides;
};

function Tree({
  className,
  children,
  expandedIds: expandedIdsProp,
  defaultExpandedIds,
  onExpandedChange,
  selectedId: selectedIdProp,
  defaultSelectedId = null,
  onSelectedChange,
  onActivate,
  expandOnSelect = true,
  guides = "hover",
  onFocus,
  onBlur,
  ref,
  ...props
}: TreeProps) {
  const treeRef = React.useRef<HTMLDivElement>(null);
  // The tree needs its root for keyboard navigation; a consumer ref must not replace it.
  const rootRef = useComposedRefs(treeRef, ref);

  const [expandedIds, setExpandedIds] = useControllableState<Set<string>>({
    prop: expandedIdsProp,
    defaultProp: defaultExpandedIds ?? new Set<string>(),
    onChange: onExpandedChange,
  });
  const [selectedId, setSelectedId] = useControllableState<string | null>({
    prop: selectedIdProp,
    defaultProp: defaultSelectedId,
    onChange: (id) => {
      if (id != null) onSelectedChange?.(id);
    },
  });
  const [focusedId, setFocusedId] = React.useState<string | null>(null);
  const [entryId, setEntryId] = React.useState<string | null>(null);
  const [typeaheadMatch, setTypeaheadMatch] = React.useState<TypeaheadMatch | null>(null);
  // Ancestor trail of the focused node, captured when it takes focus. If a later render removes the
  // node (an ancestor collapsed, a lazy fetch swapped the subtree) this is how focus knows where to
  // retreat to instead of dropping to `body`.
  const focusedPathRef = React.useRef<string[]>([]);
  // Whether DOM focus is inside the tree. Removing a focused element fires no `blur`, so this stays
  // `true` through a removal — which is exactly the case where focus has to be restored.
  const hasFocusRef = React.useRef(false);
  const typeaheadRef = React.useRef<TypeaheadState>({ buffer: "", timer: undefined, fadeTimer: undefined });

  React.useEffect(
    () => () => {
      clearTimeout(typeaheadRef.current.timer);
      clearTimeout(typeaheadRef.current.fadeTimer);
    },
    [],
  );

  const setExpanded = React.useCallback(
    (id: string, expanded: boolean) => {
      setExpandedIds((current) => {
        const next = new Set(current);
        if (expanded) next.add(id);
        else next.delete(id);
        return next;
      });
    },
    [setExpandedIds],
  );

  const expandIds = React.useCallback(
    (ids: string[]) => {
      setExpandedIds((current) => {
        const next = new Set(current);
        for (const id of ids) next.add(id);
        return next;
      });
    },
    [setExpandedIds],
  );

  const activateItem = React.useCallback(
    (activatedId: string, hasChildren: boolean, expanded: boolean) => {
      setSelectedId(activatedId);
      if (expandOnSelect && hasChildren) setExpanded(activatedId, !expanded);
      onActivate?.(activatedId);
    },
    [setSelectedId, expandOnSelect, setExpanded, onActivate],
  );

  const handleItemKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      const root = treeRef.current;
      const current = (event.target as HTMLElement | null)?.closest<HTMLElement>(ITEM_SELECTOR);
      const id = current?.dataset.treeItemId;
      if (!root || !current || !id || !root.contains(current)) return;
      // Every ancestor `TreeItem` sees the bubbled event too; only the node it was pressed on acts
      // on it, or an unclaimed key would be handled once per level of nesting.
      if (current !== event.currentTarget) return;

      // A chord with Ctrl, Meta or Alt belongs to the browser or the OS (`Ctrl+ArrowDown`,
      // `Alt+Home`); the tree binds unmodified keys only. Shift is not screened — `*` needs it.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const handler = TREE_KEY_HANDLERS[event.key] ?? (isTypeaheadKey(event) ? typeaheadTo : undefined);
      if (!handler) return;

      handler({
        event,
        root,
        current,
        id,
        hasChildren: current.dataset.treeHasChildren === "true",
        expanded: current.getAttribute("aria-expanded") === "true",
        disabled: current.getAttribute("aria-disabled") === "true",
        setExpanded,
        expandIds,
        setFocusedId,
        activate: activateItem,
        typeahead: typeaheadRef.current,
        setTypeaheadMatch,
      });
    },
    [setExpanded, expandIds, activateItem],
  );

  // Keeps the single tab stop pointing at a node that exists. Runs before paint so no frame is ever
  // committed with zero (or a vanished) `tabindex="0"` node.
  const reconcileTabStop = React.useCallback(() => {
    const root = treeRef.current;
    if (!root) return;

    if (focusedId == null) {
      // Before the tree has been entered the tab stop is the selected node — unless it is hidden
      // inside a collapsed branch, in which case the first root node stands in or the tree would
      // have no tab stop at all. Kept apart from `focusedId` so the stand-in lapses the moment the
      // selected node is rendered again.
      const hidden = selectedId != null && !findItem(root, selectedId);
      const next = hidden ? (getVisibleItems(root)[0]?.dataset.treeItemId ?? null) : null;
      if (next !== entryId) setEntryId(next);
      return;
    }

    const target = resolveFocusTarget(root, focusedId, focusedPathRef.current);
    const targetId = target?.dataset.treeItemId;
    if (!target || !targetId) return;
    if (targetId === focusedId) focusedPathRef.current = getAncestorIds(target);
    else setFocusedId(targetId);

    // Only reclaim DOM focus if the tree had it: a programmatic collapse while the user is typing
    // elsewhere must move the tab stop, not steal focus.
    const active = root.ownerDocument.activeElement;
    if (hasFocusRef.current && (!root.contains(active) || active === root)) target.focus();
  }, [focusedId, selectedId, entryId]);

  // Deliberately no dependency list: whether the focused node is still rendered depends on
  // `children`, which any parent render can change, so this has to check after every commit.
  React.useLayoutEffect(reconcileTabStop);

  const context = React.useMemo<TreeContextValue>(
    () => ({
      expandedIds: expandedIds ?? new Set<string>(),
      setExpanded,
      expandIds,
      selectedId: selectedId ?? null,
      activateItem,
      focusedId,
      setFocusedId,
      entryId,
      expandOnSelect,
      guides,
      onItemKeyDown: handleItemKeyDown,
    }),
    [
      expandedIds,
      setExpanded,
      expandIds,
      selectedId,
      activateItem,
      focusedId,
      entryId,
      expandOnSelect,
      guides,
      handleItemKeyDown,
    ],
  );

  return (
    <TreeContext.Provider value={context}>
      <TreeTypeaheadContext.Provider value={typeaheadMatch}>
        <TreeLevelContext.Provider value={1}>
          <div
            ref={rootRef}
            data-slot="tree"
            data-guides={guides}
            role="tree"
            tabIndex={-1}
            onFocus={(event) => {
              onFocus?.(event);
              hasFocusRef.current = true;
            }}
            onBlur={(event) => {
              onBlur?.(event);
              if (!event.currentTarget.contains(event.relatedTarget)) hasFocusRef.current = false;
            }}
            // `group/tree` is what the `"hover"` guide mode hangs off: hovering anywhere in the tree
            // reveals every guide at once, so you can trace a branch without hunting row by row.
            //
            // `--tree-indent` is 1.25rem so that a child's chevron lands exactly on its parent's
            // icon: the icon sits 1.5rem into the content box (chevron 0.875 + gap 0.375 + the
            // 0.25rem lead-in), and the chevron sits at the lead-in, so one step must be
            // 1.5rem - 0.25rem. Indentation, the guide offsets and the elbow reach are all derived
            // from this one value — override it and the connectors follow.
            //
            // `--tree-guide-color` is deliberately *opaque*, via `color-mix`, even though it is meant
            // to look like a 40% tint. Guide segments necessarily overlap — each row's line overshoots
            // into the row above so the two meet across the label's border, and an elbow shares its
            // column with the trunk it branches from. With a semi-transparent colour every overlap
            // composites twice and shows up as a darker stretch of line. Mixing to an opaque value up
            // front makes overlapping draws idempotent, so the tree reads as one uniform hairline.
            className={cn(
              "group/tree text-foreground flex w-full flex-col text-sm",
              "[--tree-indent:1.25rem] [--tree-guide-color:color-mix(in_oklch,var(--muted-foreground)_40%,var(--background))]",
              className,
            )}
            {...props}
          >
            {/*
            Radix requires a `Tooltip.Provider` above any `Tooltip`, and the labels mount one each
            to reveal truncated text. Providing it here rather than asking consumers to wrap their
            app keeps `Tree` self-contained; nesting inside a consumer's own provider is supported,
            and the longer delay is deliberate — instant tooltips while sweeping the pointer down a
            dense tree are noise.
          */}
            <TooltipProvider delayDuration={500}>
              <TreeItemsContainer>{children}</TreeItemsContainer>
            </TooltipProvider>
          </div>
        </TreeLevelContext.Provider>
      </TreeTypeaheadContext.Provider>
    </TreeContext.Provider>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeWithRef = withRef("Tree", Tree);

function TreeItemsContainer({ children }: { children: React.ReactNode }) {
  return useIndexedTreeChildren(children);
}

/* -------------------------------------------------------------------------------------------------
 * TreeItem
 * -----------------------------------------------------------------------------------------------*/

type TreeItemProps = React.ComponentProps<"div"> & {
  id: string;
  /**
   * Whether the node can be expanded. Kept explicit rather than inferred from rendered children so
   * a node whose children have not been fetched yet still reports `aria-expanded="false"`.
   */
  hasChildren?: boolean;
  disabled?: boolean;
};

function TreeItem({
  className,
  children,
  id,
  hasChildren = false,
  disabled = false,
  onClick,
  onFocus,
  onKeyDown,
  style,
  ...props
}: TreeItemProps) {
  const { expandedIds, setExpanded, selectedId, activateItem, focusedId, setFocusedId, entryId, onItemKeyDown } =
    useTreeContext("TreeItem");
  const level = React.useContext(TreeLevelContext);
  const { posinset, setsize, lastBranchPos } = React.useContext(TreeIndexContext);
  const labelId = `${React.useId()}-label`;

  const expanded = hasChildren && expandedIds.has(id);
  const selected = selectedId === id;

  const toggle = React.useCallback(() => {
    if (hasChildren) setExpanded(id, !expanded);
  }, [hasChildren, setExpanded, id, expanded]);

  // Routed through the tree's `activateItem` so a click and `Enter` are the same code path —
  // notably, both fire `onActivate`.
  const select = React.useCallback(() => {
    if (disabled) return;
    setFocusedId(id);
    activateItem(id, hasChildren, expanded);
  }, [disabled, setFocusedId, id, activateItem, hasChildren, expanded]);

  // Roving tabindex: the focused node is the single tab stop. Before the tree has been entered it
  // is the selected node, per the WAI-ARIA pattern, or else the first root node. `Tree`'s layout
  // effect keeps this pointing at a rendered node when the focused or selected one disappears.
  const isFirstRoot = level === 1 && posinset === 1;
  const defaultEntry = selectedId == null ? isFirstRoot : selectedId === id;
  const tabbable = focusedId ? focusedId === id : entryId ? entryId === id : defaultEntry;

  // Guides are drawn on the row (see `TreeItemLabel`), so a row has to know every ancestor trunk
  // crossing it, not just its own parent's. The set is threaded down the tree: inherit the parent's
  // and add this row's own parent level when a later sibling folder needs the line to continue past
  // this entire subtree.
  const parentItem = React.useContext(TreeItemContext);
  const inheritedTrunkLevels = parentItem?.trunkLevels ?? NO_TRUNKS;
  const trunkLevels = React.useMemo(
    () => (level > 1 && posinset < lastBranchPos ? [...inheritedTrunkLevels, level - 1] : inheritedTrunkLevels),
    [inheritedTrunkLevels, level, posinset, lastBranchPos],
  );

  const itemContext = React.useMemo<TreeItemContextValue>(
    () => ({
      id,
      labelId,
      level,
      expanded,
      hasChildren,
      selected,
      disabled,
      trunkLevels,
      toggle,
      select,
    }),
    [id, labelId, level, expanded, hasChildren, selected, disabled, trunkLevels, toggle, select],
  );

  return (
    <TreeItemContext.Provider value={itemContext}>
      <div
        // Spread first, for the same reason as `TreeItemLabel`: every ARIA attribute below is
        // maintained by the tree and must not be overridable from props.
        {...props}
        data-slot="tree-item"
        data-tree-item-id={id}
        data-tree-has-children={hasChildren}
        data-state={expanded ? "expanded" : "collapsed"}
        role="treeitem"
        // The accessible name comes from the label alone. Without this, name-from-content would
        // sweep in every descendant node's text once a branch is expanded.
        aria-labelledby={labelId}
        aria-expanded={hasChildren ? expanded : undefined}
        aria-level={level}
        aria-posinset={posinset}
        aria-setsize={setsize}
        aria-selected={selected}
        aria-disabled={disabled || undefined}
        tabIndex={tabbable ? 0 : -1}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented) return;
          onItemKeyDown(event);
        }}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          // Clicks on a descendant node are that node's business — every treeitem in the ancestor
          // chain sees the bubbled event.
          if ((event.target as HTMLElement).closest(ITEM_SELECTOR) !== event.currentTarget) return;
          select();
        }}
        onFocus={(event) => {
          onFocus?.(event);
          if (event.target === event.currentTarget) setFocusedId(id);
        }}
        style={
          {
            // Inherited by the label, which draws the elbow from the same two values.
            "--tree-guide-left": `calc(var(--tree-indent) * ${level - 2} + 0.6875rem)`,
            // Stops 0.25rem short of the row's chevron rather than touching it, so the connector
            // reads as pointing at the row instead of welded to the glyph.
            "--tree-elbow-run": "calc(var(--tree-indent) - 0.6875rem)",
            // Shared by the elbow's corner and by where the same-column trunk picks up, so the two
            // meet exactly instead of overlapping or leaving a gap.
            "--tree-elbow-radius": "0.5rem",
            ...style,
          } as React.CSSProperties
        }
        className={cn(
          "relative outline-none",
          // Direct-child selectors, deliberately not `group-*/tree-item`: tree items nest, and a
          // group variant matches *any* ancestor, so a focused or selected parent painted its focus
          // ring onto every descendant row. Backgrounds live on the label for the same reason —
          // anything painted here would spread behind the whole subtree.
          "focus-visible:[&>[data-slot=tree-item-label]]:border-ring focus-visible:[&>[data-slot=tree-item-label]]:shadow-focus",
          className,
        )}
      >
        {children}
      </div>
    </TreeItemContext.Provider>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeItemWithRef = withRef("TreeItem", TreeItem);

/* -------------------------------------------------------------------------------------------------
 * TreeItemLabel
 * -----------------------------------------------------------------------------------------------*/

const treeItemLabelVariants = cva(
  "flex w-full min-w-0 cursor-default items-center gap-1.5 rounded-md pr-2 text-left transition-colors select-none",
  {
    variants: {
      size: {
        sm: "h-6 text-xs",
        default: "h-7 text-sm",
        lg: "h-9 text-sm",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

type TreeItemLabelProps = React.ComponentProps<"div"> &
  VariantProps<typeof treeItemLabelVariants> & {
    /**
     * Decorative leading icon, rendered between the chevron and the label text. Hidden from
     * assistive tech — the node's accessible name comes from the label text alone, so anything a
     * screen reader must convey belongs in the text, not here. Swap it on expansion (open/closed
     * folders) by reading `expanded` from `useTreeItem()` inside your own icon component.
     */
    icon?: React.ReactNode;
    /**
     * Right-aligned slot for per-node adornments — a count `Badge`, a `Spinner`, a status dot. It
     * sits inside the label, so its text joins the node's accessible name: a count reads as
     * "Onboarding 3", which is usually what you want. Wrap it in `aria-hidden` yourself for purely
     * decorative content such as a spinner.
     */
    trailing?: React.ReactNode;
  };

function TreeItemLabel({ className, children, size, style, icon, trailing, ...props }: TreeItemLabelProps) {
  const { labelId, level, expanded, hasChildren, selected, disabled, trunkLevels, toggle } =
    useTreeItemContext("TreeItemLabel");
  const { guides } = useTreeContext("TreeItemLabel");
  const typeaheadMatch = React.useContext(TreeTypeaheadContext);

  // The elbow lives on the row because the label element *is* the row, so it can be sized in
  // halves of it — the curve has to land on the row's vertical centre. A connector joins a folder
  // to its subfolders, so only a branch row gets one.
  const showElbow = guides !== "none" && level > 1 && hasChildren;
  const showGuides = guides !== "none" && (showElbow || trunkLevels.length > 0);

  const textRef = React.useRef<HTMLSpanElement>(null);
  const [tooltipOpen, setTooltipOpen] = React.useState(false);

  // Truncation is measured when the tooltip would open, not tracked continuously: a
  // `ResizeObserver` per row would cost every row in a large tree for a hint almost none of them
  // need, and this answers the same question at the only moment it matters.
  const handleTooltipOpenChange = (next: boolean) => {
    const text = textRef.current;
    setTooltipOpen(next && !!text && text.scrollWidth > text.clientWidth);
  };

  return (
    <div
      // Spread first: the derived ARIA wiring below is authoritative. A consumer-supplied `id` would
      // otherwise break the `TreeItem` → `aria-labelledby` link that names the node.
      {...props}
      id={labelId}
      data-slot="tree-item-label"
      // The row is a passive label, not a control: the parent `role="treeitem"` owns focus, click
      // handling, keyboard handling and the accessible name, so a nested control would fight it.
      // `--tree-guide-left` / `--tree-elbow-run` are inherited from the `TreeItem`.
      style={{ paddingInlineStart: `calc(var(--tree-indent) * ${level - 1} + 0.25rem)`, ...style }}
      className={cn(
        treeItemLabelVariants({ size }),
        "relative border border-transparent",
        // Only selection paints a background — an open folder is already marked by its rotated
        // chevron, open-folder icon and the connectors running down from it.
        selected ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted",
        // From this node's own state, not an ancestor selector: `aria-disabled` is per-node, so a
        // disabled folder must not dim the contents underneath it.
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      {showGuides ? (
        // One absolutely-positioned layer owns every guide on this row, fixing two bugs at once.
        //
        // Paint order: the trunk used to be drawn by the `TreeItem`, an *ancestor* of every
        // descendant row. Those rows are positioned and paint an opaque hover/selected background
        // over anything an ancestor drew, so the trunk vanished behind whichever row you pointed
        // at. Drawn here it belongs to the row's own box, so it paints above that row's background
        // — and no sibling row can cover it, because every row draws its own segments.
        //
        // One coordinate system: `left` resolves against the nearest positioned ancestor's
        // *padding* box. The label carries `border border-transparent` for its focus ring while the
        // `TreeItem` carries none, so one `--tree-guide-left` landed 1px apart on the two elements
        // and the elbow/trunk overlap read as a 2px line. Both now share this container.
        <span
          data-slot="tree-item-guides"
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0",
            // The fade lives on the container, not on each line. Opacity on the parent renders the
            // whole layer into one buffer and composites it once, so a seam between two segments
            // can never double-expose mid-transition.
            guides === "hover" &&
              "opacity-0 transition-opacity group-hover/tree:opacity-100 motion-reduce:transition-none",
          )}
        >
          {trunkLevels.map((trunkLevel) => (
            <span
              key={trunkLevel}
              data-slot="tree-item-guide-trunk"
              style={{ left: `calc(var(--tree-indent) * ${trunkLevel - 1} + 0.6875rem)` }}
              // Overshoots upward by half a chevron to cross the label's border into the row above,
              // so consecutive rows tile into one unbroken line.
              className="absolute top-[-0.4375rem] bottom-0 w-0 border-l border-[var(--tree-guide-color)]"
            />
          ))}
          {showElbow ? (
            // Down the guide line, then a rounded turn right, stopping just short of this row's
            // chevron. Starts half a chevron above the row so the line emerges from under the
            // parent's chevron instead of leaving a half-row gap.
            <span
              data-slot="tree-item-guide-elbow"
              className={cn(
                "absolute top-[-0.4375rem] left-[var(--tree-guide-left)] border-[var(--tree-guide-color)]",
                "h-[calc(50%+0.4375rem)] w-[var(--tree-elbow-run)] border-b border-l",
                "rounded-bl-[var(--tree-elbow-radius)]",
              )}
            />
          ) : null}
        </span>
      ) : null}
      {hasChildren ? (
        // A pointer-only affordance, deliberately not a `<button>`: expansion is reachable from the
        // keyboard through the parent treeitem's arrow keys, so this stays non-focusable. A focusable
        // element hidden from assistive tech is a contradiction, and inside a single-tab-stop widget
        // it would also be a second focus stop reachable by pointer.
        <span
          data-slot="tree-item-indicator"
          aria-hidden="true"
          onClick={(event) => {
            // Toggle from the chevron alone, without changing the selection.
            event.stopPropagation();
            toggle();
          }}
          className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground"
        >
          <ChevronRightIcon
            data-slot="tree-item-indicator-icon"
            className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
          />
        </span>
      ) : (
        <span data-slot="tree-item-indicator-spacer" aria-hidden="true" className="size-3.5 shrink-0" />
      )}
      {icon ? (
        <span
          data-slot="tree-item-icon"
          aria-hidden="true"
          className={cn(
            "flex size-4 shrink-0 items-center justify-center [&_svg]:size-4 [&_svg]:shrink-0",
            selected ? "text-accent-foreground" : "text-muted-foreground",
          )}
        >
          {icon}
        </span>
      ) : null}
      <Tooltip open={tooltipOpen} onOpenChange={handleTooltipOpenChange}>
        <TooltipTrigger asChild>
          <span
            ref={textRef}
            data-slot="tree-item-text"
            // `truncate` clips at this span's padding box, so the typeahead pill — 2px of padding plus a
            // 1px ring outside the glyphs — needs room inside it: 4px of padding either side, with the
            // matching negative margin so the text itself does not move.
            className="-mx-1 min-w-0 flex-1 truncate px-1"
          >
            <TreeItemText match={typeaheadMatch}>{children}</TreeItemText>
          </span>
        </TooltipTrigger>
        {/*
          A purely visual repair for clipped text. The trigger is a plain `span`, so it never takes
          focus and this only ever opens on hover — and the node's accessible name already carries
          the label in full, so a screen reader is not relying on it.
        */}
        <TooltipContent>{children}</TooltipContent>
      </Tooltip>
      {trailing ? (
        <span data-slot="tree-item-trailing" className="ml-auto flex shrink-0 items-center gap-1 [&_svg]:size-3.5">
          {trailing}
        </span>
      ) : null}
    </div>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeItemLabelWithRef = withRef("TreeItemLabel", TreeItemLabel);

/**
 * The label text, with the live typeahead prefix highlighted when it matches. Only a plain-string
 * label can be split; a composed label still matches for navigation, it just gets no highlight.
 */
function TreeItemText({ match, children }: { match: TypeaheadMatch | null; children: React.ReactNode }) {
  if (!match || typeof children !== "string" || !children.toLowerCase().startsWith(match.query)) {
    return children;
  }
  const { query, fading } = match;
  return (
    <>
      <span
        data-slot="tree-item-typeahead-match"
        data-state={fading ? "fading" : "active"}
        className={cn(
          // The SW-2445 selected-state tokens: a primary tint that reads as "this is the match" on
          // a resting, hovered or selected row, in both themes. Plain spans, not `<mark>`, so the
          // label's accessible name is unchanged.
          "rounded-sm ring-1",
          // Padding either side so the ring does not hug the glyphs, with a matching negative
          // margin so the rest of the label stays put while the highlight comes and goes.
          "-mx-0.5 px-0.5",
          // Eased out over the fade window rather than snapped off; the span itself is removed
          // only once the transition has finished.
          "transition-[color,background-color,box-shadow] duration-700 ease-out motion-reduce:transition-none",
          fading
            ? "bg-transparent text-inherit ring-transparent"
            : "bg-selected text-selected-foreground ring-selected-border",
        )}
      >
        {children.slice(0, query.length)}
      </span>
      {children.slice(query.length)}
    </>
  );
}

/* -------------------------------------------------------------------------------------------------
 * TreeItemGroup
 * -----------------------------------------------------------------------------------------------*/

function TreeItemGroup({ className, children, ...props }: React.ComponentProps<"div">) {
  const { expanded, level } = useTreeItemContext("TreeItemGroup");

  // Not rendered while collapsed: keeps collapsed subtrees out of the accessibility tree entirely,
  // and makes DOM order equal visible order for keyboard traversal.
  if (!expanded) return null;

  return (
    <TreeLevelContext.Provider value={level + 1}>
      <div {...props} data-slot="tree-item-group" role="group" className={cn("flex flex-col", className)}>
        <TreeItemsContainer>{children}</TreeItemsContainer>
      </div>
    </TreeLevelContext.Provider>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeItemGroupWithRef = withRef("TreeItemGroup", TreeItemGroup);

/* -------------------------------------------------------------------------------------------------
 * TreeEmpty
 * -----------------------------------------------------------------------------------------------*/

/**
 * Placeholder row for a `Tree` (no root nodes) or a `TreeItemGroup` (a branch that is loading, came
 * back empty, or whose fetch failed) with nothing real to show (SW-2542; "Load more" is its sibling
 * `TreeLoadMore`, and the Storybook docs carry the full placement rationale for both). Renders as a
 * non-indexed, non-navigable `treeitem` rather than a
 * plain `<div>`: `role="tree"` and `role="group"` both require treeitem/group children per
 * WAI-ARIA's `aria-required-children`, so a bare paragraph would leave the container structurally
 * invalid — and some screen readers skip an invalid container's content entirely — the moment it is
 * the only child. Excluded from sibling indexing (`useIndexedTreeChildren` opts it out by identity)
 * and from keyboard traversal (`ITEM_SELECTOR` requires `data-tree-item-id`, which this does not
 * carry): there is nothing here to navigate to.
 *
 * Styled as a leaf row at this depth (read off the ambient `TreeLevelContext`, since this isn't a
 * `TreeItem` and gets no `level` of its own): the same height, inset, transparent border and
 * chevron spacer as a leaf `TreeItemLabel`, so the first child passed in lands in the icon column
 * and the next one in the text column — exactly where the node it stands in for would draw them.
 * Content is otherwise entirely up to the caller: a muted icon for an empty branch, a
 * destructive-toned one with "Failed to load" for an error, or a `Skeleton` pair for one still
 * loading. A skeleton-only placeholder has no text, so give it an
 * `aria-label` ("Loading Shared") — a `treeitem` needs an accessible name. Deliberately *not*
 * `aria-disabled`: Chromium's accessibility tree treats that as inherited by descendants (mirrored
 * by Playwright's actionability checks, which is how this was caught), so it would have made a
 * nested button unreachable by keyboard and screen readers, not just visually inert. A button inside
 * it must still stop its click from bubbling: it sits inside the enclosing `TreeItem`, whose click
 * handler walks up to the nearest treeitem and treats any unclaimed click as that node's
 * select/toggle.
 */
function TreeEmpty({ className, children, style, ...props }: React.ComponentProps<"div">) {
  const level = React.useContext(TreeLevelContext);

  return (
    <div
      {...props}
      data-slot="tree-empty"
      role="treeitem"
      aria-selected="false"
      tabIndex={-1}
      // The inset, the transparent border and the spacer below all mirror `TreeItemLabel`: drop any
      // one of them and the placeholder's icon lands in a sibling's chevron column instead of its
      // icon column.
      style={{ paddingInlineStart: `calc(var(--tree-indent) * ${level - 1} + 0.25rem)`, ...style }}
      className={cn(
        "text-muted-foreground flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md border border-transparent pr-2 text-left text-sm [&_svg]:size-4 [&_svg]:shrink-0",
        className,
      )}
    >
      <span data-slot="tree-item-indicator-spacer" aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </div>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeEmptyWithRef = withRef("TreeEmpty", TreeEmpty);

/* -------------------------------------------------------------------------------------------------
 * TreeLoadMore
 * -----------------------------------------------------------------------------------------------*/

type TreeLoadMoreProps = Omit<React.ComponentProps<"button">, "type"> &
  VariantProps<typeof treeItemLabelVariants> & {
    /** Decorative leading icon, in the same column as a leaf `TreeItemLabel`'s `icon`. */
    icon?: React.ReactNode;
  };

/**
 * "Load more" for a paginated branch — SW-2542's placement answer. Append it as the *last* child of
 * the `TreeItemGroup` (or `Tree`) it pages: a non-indexed `treeitem` like `TreeEmpty` (it never
 * claims a set slot from the real siblings above it, and arrow keys step past it), wrapping a real
 * `<button>` that fills the row and stays reachable in ordinary Tab order.
 *
 * The button is dressed as a leaf row rather than as a `Button`: same `treeItemLabelVariants` height
 * and radius, depth-correct inset, chevron spacer and icon column, and the same states — `bg-muted`
 * on hover, the `border-ring`/`shadow-focus` ring a keyboard-focused node shows, and while pressed
 * the `bg-accent` a clicked node settles into. Clicks stop here: an unclaimed click would bubble to
 * the enclosing `TreeItem` and select or collapse the branch being paged.
 */
function TreeLoadMore({ className, children = "Load more", icon, size, style, onClick, ...props }: TreeLoadMoreProps) {
  const level = React.useContext(TreeLevelContext);

  return (
    <div data-slot="tree-load-more" role="treeitem" aria-selected="false" className="flex w-full">
      <button
        data-slot="tree-load-more-button"
        {...props}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onClick?.(event);
        }}
        style={{ paddingInlineStart: `calc(var(--tree-indent) * ${level - 1} + 0.25rem)`, ...style }}
        className={cn(
          treeItemLabelVariants({ size }),
          "text-muted-foreground border border-transparent outline-none",
          "hover:bg-muted hover:text-foreground",
          "focus-visible:border-ring focus-visible:shadow-focus",
          "active:bg-accent active:text-accent-foreground",
          className,
        )}
      >
        <span data-slot="tree-item-indicator-spacer" aria-hidden="true" className="size-3.5 shrink-0" />
        {icon ? (
          <span
            data-slot="tree-item-icon"
            aria-hidden="true"
            className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-4 [&_svg]:shrink-0"
          >
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate">{children}</span>
      </button>
    </div>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const TreeLoadMoreWithRef = withRef("TreeLoadMore", TreeLoadMore);

export {
  TreeWithRef as Tree,
  TreeEmptyWithRef as TreeEmpty,
  TreeItemWithRef as TreeItem,
  TreeItemGroupWithRef as TreeItemGroup,
  TreeItemLabelWithRef as TreeItemLabel,
  TreeLoadMoreWithRef as TreeLoadMore,
  treeItemLabelVariants,
  useTreeItem,
  type TreeGuides,
  type TreeItemLabelProps,
  type TreeItemProps,
  type TreeLoadMoreProps,
  type TreeProps,
};
