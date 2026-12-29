import { type VariantProps } from "class-variance-authority";
import { CircleDashed, Check } from "lucide-react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import * as React from "react";

import { toggleVariants } from "@/components/ui/toggle";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: "horizontal" | "vertical";
  }
>({
  size: "default",
  variant: "default",
  spacing: 0,
  orientation: "horizontal",
});

function ToggleGroup({
  className,
  variant,
  size,
  spacing = 0,
  orientation = "horizontal",
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: "horizontal" | "vertical";
  }) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      data-orientation={orientation}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        "group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-lg data-[size=sm]:rounded-[min(var(--radius-md),10px)] data-[size=xs]:rounded-[min(var(--radius-md),10px)] data-vertical:flex-col data-vertical:items-stretch",
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size, spacing, orientation }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToggleGroupWithRef = withRef("ToggleGroup", ToggleGroup);

function ToggleGroupItem({
  className,
  children,
  variant = "default",
  size = "default",
  selectedIndicator,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants> & {
    /**
     * Leading indicator for the selectable state (SW-2445). `"dot"` shows a
     * faint dotted ring when off that cross-fades to a check when on — a resting
     * affordance so an item reads as "selectable" and stays legible when every
     * option is selected.
     *
     * Defaults by content: **label-only** items get `"dot"`; items that render
     * an **icon** (icon-only or icon + label) get `"none"` — the icon carries
     * the state and there's no room for a ring. The default is decided in CSS
     * from the rendered DOM (`:has(svg)`), not from the React children, so a
     * label wrapped in a `<span>`, a translation component or a tooltip still
     * keeps its ring. Pass the prop to override either way.
     */
    selectedIndicator?: "dot" | "none";
  }) {
  const context = React.useContext(ToggleGroupContext);

  // Segmented (spacing=0) items carry their own border. Applied as plain
  // `border` rather than a `group-data-*:` variant on purpose: a group-scoped
  // selector compiles to specificity (0,2,0) and would silently beat a
  // consumer's own `border-r-0`/`border-l-0` in `className` (0,1,0). Plain
  // utilities stay at (0,1,0), so `className` keeps winning — which is the
  // contract every other component here follows.
  const segmented = (context.spacing ?? 0) === 0;
  // UXT-298: overlap shared edges rather than dropping one. Focus is shown by the
  // border colour alone, so a missing edge left the focus ring open on that side.
  const overlapLeadingEdge =
    context.orientation === "vertical" ? "[&:not(:first-child)]:-mt-px" : "[&:not(:first-child)]:-ml-px";

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      className={cn(
        "shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 focus:z-10 focus-visible:z-10 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-lg group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-lg group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-lg group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-lg " +
          // SW-2588: xs/sm end corners follow the smaller radius so a segmented
          // group matches Button/Toggle at those sizes (base above rounds to lg).
          "group-data-[size=xs]/toggle-group:group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-[min(var(--radius-md),10px)] group-data-[size=xs]/toggle-group:group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-[min(var(--radius-md),10px)] group-data-[size=xs]/toggle-group:group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-[min(var(--radius-md),10px)] group-data-[size=xs]/toggle-group:group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-[min(var(--radius-md),10px)] group-data-[size=sm]/toggle-group:group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-[min(var(--radius-md),10px)] group-data-[size=sm]/toggle-group:group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-[min(var(--radius-md),10px)] group-data-[size=sm]/toggle-group:group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-[min(var(--radius-md),10px)] group-data-[size=sm]/toggle-group:group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-[min(var(--radius-md),10px)]",
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        // SW-2445: every segmented item is bordered (not only variant=outline),
        // so the group always reads as outlined and stays countable when all are
        // selected. Border + rounded corners live on the same element, so the
        // selected fill always aligns with the outline. Overlapping items paint
        // over their left neighbour, so a selected item is raised to keep its
        // edge — below focus, which wins the shared edge.
        segmented && "border border-input data-[state=on]:not-focus-visible:z-5",
        segmented && overlapLeadingEdge,
        className,
      )}
      {...props}
    >
      {selectedIndicator !== "none" && (
        <span
          aria-hidden
          data-slot="toggle-group-indicator"
          className={cn(
            "grid size-4 shrink-0 place-items-center [&>svg]:[grid-area:1/1]",
            // Content-aware default, decided in CSS rather than by inspecting
            // React children: hide the ring when the item renders any *other*
            // svg (an icon carries the state). Inspecting children would treat
            // a `<span>`-wrapped or translated label as "has icon" and silently
            // drop the ring — misaligning a group that mixes plain and wrapped
            // labels. `display:none` also drops the slot, so no layout shift.
            selectedIndicator === undefined &&
              "group-has-[svg:not([data-slot=toggle-group-indicator]_svg)]/toggle:hidden",
          )}
        >
          <CircleDashed
            data-slot="toggle-group-indicator-icon"
            className="size-3.5 text-muted-foreground/50 transition-opacity group-data-[state=on]/toggle:opacity-0"
          />
          <Check
            data-slot="toggle-group-indicator-icon"
            className="size-3.5 opacity-0 transition-opacity group-data-[state=on]/toggle:opacity-100"
          />
        </span>
      )}
      {children}
    </ToggleGroupPrimitive.Item>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ToggleGroupItemWithRef = withRef("ToggleGroupItem", ToggleGroupItem);

export { ToggleGroupWithRef as ToggleGroup, ToggleGroupItemWithRef as ToggleGroupItem };
