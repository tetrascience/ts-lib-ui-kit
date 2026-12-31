"use client";

import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { inertProp, withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

/** Gap between a floating toolbar and its container's edges, px. The one place to change it for every host. */
export const TOOLBAR_INSET = 4;
/** Height of the bar, px, border-box in the floating card. */
export const TOOLBAR_HEIGHT = { default: 36, compact: 28 } as const;
/** Height of a {@link ToolbarRow} holding 24 px controls, px, its 1 px divider included. */
export const TOOLBAR_ROW_HEIGHT = { default: 36, compact: 32 } as const;
/** Air between a floating toolbar and the row that `scroll-padding-top` lands under it, px. */
const SCROLL_AIR = 4;

/**
 * The floating surface. `toolbar-glass` carries the opaque `--card` fallback for
 * no `backdrop-filter`, `prefers-reduced-transparency` and forced-colors
 * (`src/index.tailwind.css`). The fill is thin enough that lines show through
 * it, and only `--foreground` stays at 4.5:1 on it (`toolbar.test.ts`), so
 * nothing on the glass may use `--muted-foreground`.
 */
export const TOOLBAR_GLASS =
  "toolbar-glass rounded-sm border border-foreground/10 bg-background/40 text-foreground backdrop-blur-sm";

const toolbarVariants = cva("flex shrink-0 flex-col text-xs", {
  variants: {
    variant: {
      attached: "text-muted-foreground",
      floating: cn("absolute inset-x-(--toolbar-inset) top-(--toolbar-inset) z-20", TOOLBAR_GLASS),
    },
    size: { default: "", compact: "" },
  },
  defaultVariants: { variant: "floating", size: "default" },
});

export type ToolbarVariant = NonNullable<VariantProps<typeof toolbarVariants>["variant"]>;
export type ToolbarSize = NonNullable<VariantProps<typeof toolbarVariants>["size"]>;

/** Parts used outside a `Toolbar` paint themselves as the attached strip. */
const ToolbarContext = React.createContext<{ variant: ToolbarVariant; size: ToolbarSize }>({
  variant: "attached",
  size: "default",
});

export interface ToolbarBodyPaddingOptions {
  variant?: ToolbarVariant;
  size?: ToolbarSize;
  /** Heights of the open {@link ToolbarRow}s, px, dividers included. */
  rows?: readonly number[];
  inset?: number;
}

/**
 * Room a scrolling body leaves for the toolbar over it: `paddingTop` keeps the
 * first line clear of the bar and `scrollPaddingTop` lands focused and
 * scrolled-to lines below it. Both are 0 when the toolbar is attached, since it
 * is then in flow.
 */
export function toolbarBodyPadding({
  variant = "floating",
  size = "default",
  rows = [],
  inset = TOOLBAR_INSET,
}: ToolbarBodyPaddingOptions = {}): { paddingTop: number; scrollPaddingTop: number } {
  if (variant === "attached") return { paddingTop: 0, scrollPaddingTop: 0 };
  const card = rows.reduce((height, row) => height + row, TOOLBAR_HEIGHT[size]);
  return { paddingTop: inset + card + inset, scrollPaddingTop: inset + card + SCROLL_AIR };
}

/**
 * {@link toolbarBodyPadding} as custom properties, for a scroller further down
 * the tree: set them on the body's wrapper and give the scroller
 * `pt-(--toolbar-body-pad) scroll-pt-(--toolbar-scroll-pad)`.
 */
export function toolbarBodyVars(options?: ToolbarBodyPaddingOptions): React.CSSProperties {
  const { paddingTop, scrollPaddingTop } = toolbarBodyPadding(options);
  return {
    "--toolbar-body-pad": `${paddingTop}px`,
    "--toolbar-scroll-pad": `${scrollPaddingTop}px`,
  } as React.CSSProperties;
}

const CONTROLS = "button, a[href], input, select, textarea, [tabindex]";
/** Controls that use the arrow keys themselves. */
const OWNS_ARROWS = "input:not([type=checkbox], [type=button]), select, textarea, [contenteditable=true]";

/** The controls of `toolbar` that Tab can reach right now. */
function reachableControls(toolbar: HTMLElement): HTMLElement[] {
  return [...toolbar.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (control) =>
      control.tabIndex >= 0 &&
      !control.matches(":disabled") &&
      !control.closest("[inert]") &&
      control.getClientRects().length > 0,
  );
}

/** Left / Right / Home / End between the controls, as `role="toolbar"` promises. Each control also stays a tab stop. */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  const { currentTarget: toolbar, target, key } = event;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  // A menu opened from the toolbar is portalled, but its keys still bubble here through React.
  if (!(target instanceof HTMLElement) || !toolbar.contains(target) || target.matches(OWNS_ARROWS)) return;
  const controls = reachableControls(toolbar);
  const current = controls.indexOf(target);
  if (current === -1) return;
  const next: Record<string, number> = {
    ArrowLeft: (current - 1 + controls.length) % controls.length,
    ArrowRight: (current + 1) % controls.length,
    Home: 0,
    End: controls.length - 1,
  };
  if (!(key in next)) return;
  event.preventDefault();
  controls[next[key]].focus();
}

export interface ToolbarProps extends React.ComponentProps<"div">, VariantProps<typeof toolbarVariants> {
  /** Gap to the container's edges when floating, px. */
  inset?: number;
}

/**
 * The header of a viewer: a title, a summary and actions over a scrolling body.
 *
 * - `floating` (default): a translucent card over the body. The container must be
 *   positioned (`relative`), and the body makes room with
 *   {@link toolbarBodyPadding} or {@link toolbarBodyVars}.
 * - `attached`: a tinted strip in flow above the body. Use it beside a
 *   `CodeBlock`, so the two headers match.
 *
 * Give it an `aria-label`. Put the bar's content in `ToolbarMain`, and further
 * strips, such as find, in `ToolbarRow`.
 */
function Toolbar({
  variant,
  size,
  inset = TOOLBAR_INSET,
  className,
  style,
  onKeyDown,
  children,
  ...props
}: ToolbarProps) {
  const context = React.useMemo(
    () => ({ variant: variant ?? "floating", size: size ?? "default" }) as const,
    [variant, size],
  );
  return (
    <ToolbarContext.Provider value={context}>
      <div
        data-slot="toolbar"
        data-variant={context.variant}
        data-size={context.size}
        role="toolbar"
        aria-orientation="horizontal"
        className={cn(toolbarVariants(context), className)}
        style={{ "--toolbar-inset": `${inset}px`, ...style } as React.CSSProperties}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          moveFocus(event);
        }}
        {...props}
      >
        {children}
      </div>
    </ToolbarContext.Provider>
  );
}

/** React 18 wrapper for {@link Toolbar}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarWithRef = withRef("Toolbar", Toolbar);

/** 36 / 28 px of bar: its border included when attached, less the card's two 1 px edges when floating. */
const mainVariants = cva("flex items-center justify-between gap-2 text-xs", {
  variants: {
    variant: { attached: "border-b bg-muted/80 text-muted-foreground", floating: "bg-transparent" },
    size: { default: "px-3", compact: "px-2" },
  },
  compoundVariants: [
    { variant: "attached", size: "default", className: "min-h-9 pt-2 pb-[7px]" },
    { variant: "attached", size: "compact", className: "min-h-7 pt-1.5 pb-[5px]" },
    { variant: "floating", size: "default", className: "min-h-[34px] py-[7px]" },
    { variant: "floating", size: "compact", className: "min-h-[26px] py-[5px]" },
  ],
});

/** The bar itself: `ToolbarTitle`, `ToolbarSummary` and `ToolbarActions` on one line. */
function ToolbarMain({ className, size, ...props }: React.ComponentProps<"div"> & { size?: ToolbarSize }) {
  const context = React.useContext(ToolbarContext);
  return (
    <div
      data-slot="toolbar-main"
      className={cn(mainVariants({ variant: context.variant, size: size ?? context.size }), className)}
      {...props}
    />
  );
}

/** React 18 wrapper for {@link ToolbarMain}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarMainWithRef = withRef("ToolbarMain", ToolbarMain);

/** The file or document name, in mono. It truncates only after `ToolbarSummary` has given up all its width. */
function ToolbarTitle({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="toolbar-title" className={cn("min-w-0 shrink truncate font-mono", className)} {...props} />;
}

/** React 18 wrapper for {@link ToolbarTitle}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarTitleWithRef = withRef("ToolbarTitle", ToolbarTitle);

/** Plain text after the title, behind a `·`: a count, a scope, a state word. It is the first part to truncate. */
function ToolbarSummary({ className, children, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="toolbar-summary"
      // `flex-auto`, not `flex-1`: a 0% basis has nothing to shrink, so the
      // weight would never apply and the title would yield along with it.
      className={cn("min-w-0 flex-auto shrink-[1000] truncate text-xs tabular-nums", className)}
      {...props}
    >
      <span aria-hidden="true" className="mx-1">
        ·
      </span>
      {children}
    </span>
  );
}

/** React 18 wrapper for {@link ToolbarSummary}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarSummaryWithRef = withRef("ToolbarSummary", ToolbarSummary);

/** The controls at the bar's end. Made for `icon-sm` ghost buttons (`icon-xs` when compact); it never shrinks. */
function ToolbarActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="toolbar-actions"
      className={cn("-my-1 -mr-1 ml-auto flex shrink-0 items-center gap-2", className)}
      {...props}
    />
  );
}

/** React 18 wrapper for {@link ToolbarActions}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarActionsWithRef = withRef("ToolbarActions", ToolbarActions);

/** 36 / 32 px around 24 px controls, divider included. */
const rowVariants = cva("flex items-center gap-2 text-xs", {
  variants: {
    variant: {
      attached: "border-b bg-muted/80 text-muted-foreground",
      floating: "border-t border-foreground/10",
    },
    size: { default: "px-3", compact: "px-2" },
  },
  compoundVariants: [
    { variant: "attached", size: "default", className: "pt-1.5 pb-[5px]" },
    { variant: "attached", size: "compact", className: "pt-1 pb-[3px]" },
    { variant: "floating", size: "default", className: "pt-[5px] pb-1.5" },
    { variant: "floating", size: "compact", className: "pt-[3px] pb-1" },
  ],
});

export interface ToolbarRowProps extends React.ComponentProps<"div"> {
  /** Whether the row shows. It animates its height, and is `inert` while closed. */
  open?: boolean;
  size?: ToolbarSize;
  /** Classes for the padded strip inside the animated wrapper. */
  contentClassName?: string;
}

/**
 * A further strip in the same surface, such as find. Its divider collapses with
 * it. When floating, pass the open row's height to {@link toolbarBodyPadding}
 * as `rows` ({@link TOOLBAR_ROW_HEIGHT} for 24 px controls).
 */
function ToolbarRow({ open = true, size, className, contentClassName, children, ...props }: ToolbarRowProps) {
  const context = React.useContext(ToolbarContext);
  return (
    <div
      data-slot="toolbar-row"
      data-state={open ? "open" : "closed"}
      {...inertProp(!open)}
      className={cn(
        "grid contain-[layout_paint]",
        "transition-[grid-template-rows] ease-out motion-reduce:transition-none",
        "data-[state=open]:[grid-template-rows:1fr] data-[state=open]:duration-[160ms]",
        "data-[state=closed]:[grid-template-rows:0fr] data-[state=closed]:duration-[120ms]",
        className,
      )}
      {...props}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={cn(rowVariants({ variant: context.variant, size: size ?? context.size }), contentClassName)}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** React 18 wrapper for {@link ToolbarRow}; see its documentation. */
// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToolbarRowWithRef = withRef("ToolbarRow", ToolbarRow);

export {
  ToolbarWithRef as Toolbar,
  ToolbarActionsWithRef as ToolbarActions,
  ToolbarMainWithRef as ToolbarMain,
  ToolbarRowWithRef as ToolbarRow,
  ToolbarSummaryWithRef as ToolbarSummary,
  ToolbarTitleWithRef as ToolbarTitle,
  toolbarVariants,
};
