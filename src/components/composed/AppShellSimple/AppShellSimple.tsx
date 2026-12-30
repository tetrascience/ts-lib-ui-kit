/**
 * AppShellSimple (SW-2410) — a Data App Shell stripped down to just two zones:
 * a full-width **top bar** and a three-state **side nav**. For apps that don't
 * need the full `DataAppShell` (no secondary nav, right panel, horizontal nav
 * variant, or mobile Sheet).
 *
 *  - The side-nav control **lives in the top bar** (far left, above the nav).
 *    It ping-pongs the nav through three states — labels ↔ icons ↔ hidden —
 *    and dragging the nav's right border snaps between the same three.
 *  - The **breadcrumb is the top bar name** — it sits right after the toggle.
 *
 * Composes existing kit primitives (`TopBar`, `DataAppShellPrimaryNav`,
 * `Breadcrumb`, `Button`, `Tooltip`).
 */
import { PanelLeft } from "lucide-react";
import * as React from "react";

import {
  type AppShellSimpleNavState,
  dirFor,
  indexOfNav,
  LAST_NAV,
  NAV_ORDER,
  NAV_WIDTH,
  type NavCursor,
  navToggleLabel,
  nextNav,
  resolveCursor,
  SIDEBAR_WIDTH,
  snapNav,
} from "./navState";

import { WithBuildInfoFooter } from "@/components/composed/BuildInfoFooter/BuildInfoFooter";
import { DataAppShellPrimaryNav, type NavGroup, type NavPage } from "@/components/composed/DataAppShell";
import { TopBar } from "@/components/composed/TopBar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { inertProp } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

export type { AppShellSimpleNavState } from "./navState";

// =============================================================================
// Types
// =============================================================================

export interface AppShellSimpleCrumb {
  /** Display label */
  label: string;
  /** If set, the crumb renders as a link */
  href?: string;
  /** Click handler when there's no `href` */
  onClick?: () => void;
}

export interface AppShellSimpleProps {
  /**
   * Whether the app has a side nav at all (default `true`). When `false`, the
   * shell renders as a top bar + full-width body: no nav zone, and no top-bar
   * toggle. This is the app-level switch — distinct from the runtime `hidden`
   * nav state, which the end user can toggle back open. `navGroups` is ignored
   * when `showNav` is `false`.
   */
  showNav?: boolean;
  /** Nav groups rendered in the side nav (ignored when `showNav` is `false`) */
  navGroups?: NavGroup[];
  /** Controlled active page id — takes precedence over per-page `isActive` */
  activeKey?: string;
  /** Called with the selected page id after the page's own `onClick` */
  onSelect?: (key: string, page: NavPage) => void;
  /** Breadcrumb trail — the top bar name */
  breadcrumbs: AppShellSimpleCrumb[];
  /** Top-bar slot between the nav toggle and the breadcrumb (e.g. an app switcher) */
  headerStart?: React.ReactNode;
  /** Slot after the breadcrumb in the top bar's left group, as in `DataAppShell` */
  headerLeft?: React.ReactNode;
  /** Center "context" slot in the top bar (e.g. a version or status selector) */
  headerCenter?: React.ReactNode;
  /** Right-side top bar actions (e.g. notifications, user menu) */
  headerActions?: React.ReactNode;
  /** Bottom-of-nav user slot */
  userMenu?: React.ReactNode;
  /** Uncontrolled initial nav state (default `sidebar`) */
  defaultNav?: AppShellSimpleNavState;
  /** Controlled nav state — pair with `onNavChange`; overrides `defaultNav` */
  nav?: AppShellSimpleNavState;
  /** Fired whenever the nav state changes (toggle, drag, or keyboard resize) */
  onNavChange?: (nav: AppShellSimpleNavState) => void;
  /**
   * Collapse the sidebar to the icon rail at 1023px wide and below, as
   * `DataAppShell` does. Widening again restores the sidebar unless the user
   * changed the nav meanwhile. Defaults to `true`.
   */
  autoCollapse?: boolean;
  /**
   * App version, shown in the build-info footer (rendered when this or `commitSha` is set).
   * The footer follows the content; a page that fills the viewport and scrolls internally
   * puts `data-ts-shell-fill` on its outermost element (`AssistantLayout` needs nothing).
   */
  version?: string;
  /** Short commit SHA, shown in the build-info footer */
  commitSha?: string;
  /** Main content */
  children: React.ReactNode;
}

const EMPTY_NAV_GROUPS: NavGroup[] = [];
// Matches DataAppShell's breakpoint. A width prop can come later if apps need one.
const AUTO_COLLAPSE_QUERY = "(max-width: 1023px)";

// =============================================================================
// Breadcrumb trail — the top bar name
// =============================================================================

function ShellBreadcrumb({ items }: { items: AppShellSimpleCrumb[] }) {
  return (
    // UXT-178: clip at the trail's own edge instead of painting over the header
    // actions. -m-1/p-1 leaves room for the links' 3px focus outline.
    <Breadcrumb className="-m-1 min-w-0 overflow-hidden p-1">
      <BreadcrumbList className="flex-nowrap min-w-0">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const isClickable = !isLast && (!!item.href || !!item.onClick);
          const title = typeof item.label === "string" ? item.label : undefined;
          return (
            <React.Fragment key={`${item.label}-${index}`}>
              {index > 0 && <BreadcrumbSeparator className="shrink-0">/</BreadcrumbSeparator>}
              {/* Every crumb truncates and stops at 1em; ancestors shrink first, so the current page stays readable longest. */}
              <BreadcrumbItem className={isLast ? "min-w-[1em]" : "min-w-[1em] shrink-4"}>
                {isLast ? (
                  <BreadcrumbPage className="truncate font-medium" title={title}>
                    {item.label}
                  </BreadcrumbPage>
                ) : isClickable && item.href ? (
                  <BreadcrumbLink href={item.href} className="truncate text-primary" title={title}>
                    {item.label}
                  </BreadcrumbLink>
                ) : isClickable && item.onClick ? (
                  <BreadcrumbLink asChild className="truncate text-primary">
                    <button type="button" className="cursor-pointer" onClick={item.onClick} title={title}>
                      {item.label}
                    </button>
                  </BreadcrumbLink>
                ) : (
                  <span className="truncate" title={title}>
                    {item.label}
                  </span>
                )}
              </BreadcrumbItem>
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

// =============================================================================
// Top-bar side-nav toggle — the collapse/expand control (SW-2410).
// =============================================================================

function SideNavToggle({ label, onCycle }: { label: string; onCycle: () => void }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            data-slot="app-shell-simple-nav-toggle"
            variant="ghost"
            size="icon"
            aria-label={label}
            // size-8 (32px) so the hover highlight box matches the nav icon box;
            // -ml-1 centers the icon on the nav's 24px gutter (TopBar has px-3);
            // hover uses sidebar-accent (not the ghost default accent) to match the
            // nav-row hover on the shared sidebar surface; no press inset.
            className="-ml-1 shrink-0 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground active:translate-y-0"
            onClick={onCycle}
          >
            <PanelLeft className="size-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// =============================================================================
// AppShellSimple — two zones: full-width top bar + collapsible side nav
// =============================================================================

export function AppShellSimple({
  showNav = true,
  navGroups = EMPTY_NAV_GROUPS,
  activeKey,
  onSelect,
  breadcrumbs,
  headerStart,
  headerLeft,
  headerCenter,
  headerActions,
  userMenu,
  defaultNav = "sidebar",
  nav: navProp,
  onNavChange,
  autoCollapse = true,
  version,
  commitSha,
  children,
}: AppShellSimpleProps) {
  // The cursor is always local: `index` is only authoritative while
  // uncontrolled, but `dir` (which way the ping-pong is travelling) has no
  // prop equivalent and is tracked here in both modes.
  const [cursor, setCursor] = React.useState<NavCursor>(() => {
    const index = indexOfNav(navProp ?? defaultNav);
    return { index, dir: dirFor(index) };
  });

  // A controlled index moved by the parent invalidates our stored direction.
  const { index, dir } = resolveCursor(cursor, navProp);
  const navState = NAV_ORDER[index];

  // Set while the media query, not the user, collapsed the nav. Any user
  // change clears it, so the user's own choice outlives the breakpoint.
  const autoCollapsedRef = React.useRef(false);

  const applyNav = React.useCallback(
    (next: NavCursor, { auto = false } = {}) => {
      if (!auto) autoCollapsedRef.current = false;
      setCursor(next);
      if (next.index !== index) onNavChange?.(NAV_ORDER[next.index]);
    },
    [index, onNavChange],
  );

  // UXT-274: collapse sidebar → rail below the breakpoint, as DataAppShell
  // does. dir -1 makes one toggle click undo it. The handler lives in a ref so
  // the subscription doesn't re-run on every render.
  const applyAutoCollapseRef = React.useRef((matches: boolean) => void matches);
  applyAutoCollapseRef.current = (matches: boolean) => {
    if (matches && navState === "sidebar") {
      applyNav({ index: indexOfNav("rail"), dir: -1 }, { auto: true });
      autoCollapsedRef.current = true;
    } else if (!matches && autoCollapsedRef.current) {
      // Restore only the state the auto-collapse produced. A controlled parent
      // may have moved the nav since without going through applyNav.
      autoCollapsedRef.current = false;
      if (navState === "rail") {
        applyNav({ index: indexOfNav("sidebar"), dir: dirFor(indexOfNav("sidebar")) });
      }
    }
  };

  React.useEffect(() => {
    if (!autoCollapse || !showNav) return;
    const mql = window.matchMedia(AUTO_COLLAPSE_QUERY);
    applyAutoCollapseRef.current(mql.matches);
    const onChange = (e: MediaQueryListEvent) => applyAutoCollapseRef.current(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [autoCollapse, showNav]);

  const nextCursor = nextNav({ index, dir });
  const cycleNav = () => applyNav(nextCursor);
  // Label describes the transition the next click performs.
  const nextLabel = navToggleLabel(index, nextCursor.index);

  // Drag the border to snap between the three states (widest → slimmest:
  // icon + text → icon rail → fully closed). Pointer capture keeps the drag
  // scoped to the handle — no window listeners to leak.
  //
  // The nav zone stays mounted at `width: 0` in the `hidden` state rather than
  // unmounting: unmounting mid-drag destroyed the element holding pointer
  // capture, so `pointerup` never came back and `resizing` stuck on. Keeping it
  // mounted also makes the handle draggable back out of `hidden`.
  const navId = React.useId();
  const navRef = React.useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = React.useState(false);
  const snapToPointer = (clientX: number) =>
    applyNav(snapNav(clientX - (navRef.current?.getBoundingClientRect().left ?? 0)));

  const stepNav = (delta: 1 | -1) => {
    const target = Math.min(LAST_NAV, Math.max(0, index + delta));
    if (target !== index) applyNav({ index: target, dir: dirFor(target) });
  };

  const onHandleKeyDown = (e: React.KeyboardEvent) => {
    // ← narrower · → wider, matching the on-screen direction of the drag
    // (the arrow moves the nav's right border the same way).
    const move: Record<string, () => void> = {
      ArrowLeft: () => stepNav(1),
      ArrowRight: () => stepNav(-1),
      Home: () => applyNav({ index: 0, dir: dirFor(0) }),
      End: () => applyNav({ index: LAST_NAV, dir: dirFor(LAST_NAV) }),
    };
    const action = move[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  };

  const isHidden = navState === "hidden";

  return (
    <div
      data-slot="app-shell-simple"
      data-nav-state={navState}
      className={cn(
        "grid h-screen w-full overflow-hidden [grid-template-rows:auto_minmax(0,1fr)]",
        showNav
          ? "[grid-template-columns:auto_minmax(0,1fr)] [grid-template-areas:'top_top'_'nav_body']"
          : "[grid-template-columns:minmax(0,1fr)] [grid-template-areas:'top'_'body']",
        resizing && "select-none cursor-col-resize",
      )}
    >
      {/* Top bar */}
      <div className="[grid-area:top] min-w-0">
        <TopBar
          left={
            <>
              {showNav && <SideNavToggle label={nextLabel} onCycle={cycleNav} />}
              {/* shrink-0: only the breadcrumb gives up width when the left group is tight. */}
              {headerStart != null && (
                <div data-slot="app-shell-simple-header-start" className="shrink-0">
                  {headerStart}
                </div>
              )}
              <ShellBreadcrumb items={breadcrumbs} />
              {headerLeft != null && (
                <div data-slot="app-shell-simple-header-left" className="shrink-0">
                  {headerLeft}
                </div>
              )}
            </>
          }
          center={headerCenter}
          right={headerActions}
        />
      </div>

      {/* Side nav — sidebar (labels), rail (icons), or collapsed to zero width
          when hidden; the toggle ping-pongs and the border drag snaps between
          states. Omitted entirely when the app opts out (`showNav={false}`). */}
      {showNav && (
        <div
          ref={navRef}
          id={navId}
          data-slot="app-shell-simple-nav"
          data-nav-state={navState}
          className={cn(
            "[grid-area:nav] relative min-h-0 flex flex-col shrink-0 bg-sidebar h-full transition-[width] duration-200",
            // The divider is an overlay rather than `border-r`: under
            // `box-sizing: border-box` a 1px border is taken out of
            // `NAV_WIDTH`, so the 48px rail only offered 47px to the 8 + 32 + 8
            // its padding and `size-8` icon chips need. The chip then centred on
            // a half pixel and its tint was antialiased into a pale seam down
            // both edges. Drawing the divider on top keeps the content box
            // exactly `NAV_WIDTH`, so the snap thresholds, the grid column and
            // the separator's `aria-valuenow` all stay true to what renders.
            // `pointer-events-none` keeps it clear of the drag handle below.
            isHidden
              ? "overflow-hidden"
              : "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-sidebar-border after:content-['']",
          )}
          style={{ width: NAV_WIDTH[navState] }}
        >
          {/* `inert` keeps the collapsed nav out of the tab order and the
              accessibility tree while it stays mounted for the drag handle.
              `inertProp` spells it so React 18 applies it too (UXT-77). */}
          <div
            data-slot="app-shell-simple-nav-content"
            className="h-full w-full overflow-hidden"
            {...inertProp(isHidden)}
          >
            <DataAppShellPrimaryNav
              variant={navState === "rail" ? "rail" : "sidebar"}
              aria-label="Application navigation"
              navGroups={navGroups}
              activeKey={activeKey}
              onSelect={onSelect}
              user={userMenu}
              className="h-full w-full"
            />
          </div>
          {/* Drag handle on the right border — snaps between the nav states.
              Also a keyboard-operable window splitter (arrows / Home / End).
              It leaves the tab order while the nav is hidden (UXT-436): the
              zero-width zone clips its focus ring, so a Tab stop here would be
              invisible. The top-bar toggle reopens the nav from the keyboard.
              Not `inert`: that would also drop focus when End or the arrows
              hide the nav from the handle itself, so they could not reopen it. */}
          <div
            role="separator"
            tabIndex={isHidden ? -1 : 0}
            aria-orientation="vertical"
            aria-label="Resize navigation"
            aria-controls={navId}
            aria-valuemin={0}
            aria-valuemax={SIDEBAR_WIDTH}
            aria-valuenow={NAV_WIDTH[navState]}
            aria-valuetext={navState}
            onKeyDown={onHandleKeyDown}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setResizing(true);
            }}
            onPointerMove={(e) => {
              if (!resizing) return;
              // Defensive: a lost capture can strand `resizing` on, which would
              // otherwise turn a plain hover into a resize.
              if (e.buttons === 0) {
                setResizing(false);
                return;
              }
              snapToPointer(e.clientX);
            }}
            onPointerUp={() => setResizing(false)}
            onPointerCancel={() => setResizing(false)}
            onLostPointerCapture={() => setResizing(false)}
            className={cn(
              "absolute top-0 right-0 z-10 h-full translate-x-1/2 cursor-col-resize transition-colors hover:bg-primary/40 focus-visible:outline-none focus-visible:bg-primary/60 focus-visible:ring-2 focus-visible:ring-ring",
              isHidden ? "w-3" : "w-1.5",
              resizing && "bg-primary/60",
            )}
          />
        </div>
      )}

      {/* Body */}
      <main
        data-slot="app-shell-simple-content"
        className="[grid-area:body] min-h-0 min-w-0 overflow-auto bg-background"
      >
        <WithBuildInfoFooter show={Boolean(version || commitSha)} version={version} commitSha={commitSha}>
          {children}
        </WithBuildInfoFooter>
      </main>
    </div>
  );
}
