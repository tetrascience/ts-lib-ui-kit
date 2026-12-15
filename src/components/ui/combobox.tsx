"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react";
import { ChevronDownIcon, XIcon, CheckIcon } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { PortalContainerContext } from "@/lib/portal-container";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

const Combobox = ComboboxPrimitive.Root;

function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />;
}

function ComboboxTrigger({ className, children, ...props }: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger
      aria-label="Toggle options"
      data-slot="combobox-trigger"
      className={cn("[&_svg:not([class*='size-'])]:size-4", className)}
      {...props}
    >
      {children}
      <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxTriggerWithRef = withRef("ComboboxTrigger", ComboboxTrigger);

function ComboboxClear({ className, ...props }: ComboboxPrimitive.Clear.Props) {
  return (
    <ComboboxPrimitive.Clear
      aria-label="Clear"
      data-slot="combobox-clear"
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      className={cn(className)}
      {...props}
    >
      <XIcon className="pointer-events-none" />
    </ComboboxPrimitive.Clear>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxClearWithRef = withRef("ComboboxClear", ComboboxClear);

function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  size,
  ...props
}: ComboboxPrimitive.Input.Props & {
  showTrigger?: boolean;
  showClear?: boolean;
  /** Shared control scale (SW-2591): xs 24 / sm 28 / default 32 / lg 36. */
  size?: "xs" | "sm" | "default" | "lg";
}) {
  return (
    <InputGroup size={size} className={cn("w-auto bg-card", className)}>
      <ComboboxPrimitive.Input render={<InputGroupInput disabled={disabled} />} {...props} />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            asChild
            data-slot="input-group-button"
            className="group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent"
            disabled={disabled}
          >
            <ComboboxTriggerWithRef />
          </InputGroupButton>
        )}
        {showClear && <ComboboxClearWithRef disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxInputWithRef = withRef("ComboboxInput", ComboboxInput);

function ComboboxContent({
  className,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: ComboboxPrimitive.Popup.Props &
  Pick<ComboboxPrimitive.Positioner.Props, "side" | "align" | "sideOffset" | "alignOffset" | "anchor">) {
  const container = React.useContext(PortalContainerContext);
  return (
    // Inside an overlay, render into it so the list stacks with it and a modal's scroll lock lets it scroll.
    <ComboboxPrimitive.Portal data-slot="combobox-portal" className="contents" container={container ?? undefined}>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50"
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          data-chips={!!anchor}
          className={cn(
            // A modal Radix Dialog sets pointer-events: none on <body>; Base UI's portal sits outside it.
            "group/combobox-content pointer-events-auto relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-elevation-4 ring-1 ring-foreground/10 duration-100 data-[chips=true]:min-w-(--anchor-width) data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:border-input/30 *:data-[slot=input-group]:bg-input/30 *:data-[slot=input-group]:shadow-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
          {...props}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxContentWithRef = withRef("ComboboxContent", ComboboxContent);

function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn(
        "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxListWithRef = withRef("ComboboxList", ComboboxList);

function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={<span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />}
      >
        <CheckIcon className="pointer-events-none" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxItemWithRef = withRef("ComboboxItem", ComboboxItem);

function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
  return <ComboboxPrimitive.Group data-slot="combobox-group" className={cn(className)} {...props} />;
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxGroupWithRef = withRef("ComboboxGroup", ComboboxGroup);

function ComboboxLabel({ className, ...props }: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn("px-2 py-1.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxLabelWithRef = withRef("ComboboxLabel", ComboboxLabel);

function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
  return <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />;
}

function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn(
        "hidden w-full justify-center py-2 text-center text-sm text-muted-foreground group-data-empty/combobox-content:flex",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxEmptyWithRef = withRef("ComboboxEmpty", ComboboxEmpty);

function ComboboxSeparator({ className, ...props }: ComboboxPrimitive.Separator.Props) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      aria-hidden="true"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxSeparatorWithRef = withRef("ComboboxSeparator", ComboboxSeparator);

function ComboboxChips({
  className,
  children,
  size = "default",
  showTrigger = true,
  ...props
}: React.ComponentPropsWithRef<typeof ComboboxPrimitive.Chips> &
  ComboboxPrimitive.Chips.Props & {
    /** Shared control scale (SW-2591): base height + chip/remove scale via group-data. */
    size?: "xs" | "sm" | "default" | "lg";
    /** Dropdown-toggle chevron at the inline end (default `true`) — mirrors
     *  `ComboboxInput` so single- and multi-select share the affordance (SW-2583). */
    showTrigger?: boolean;
  }) {
  return (
    <ComboboxPrimitive.Chips
      data-slot="combobox-chips"
      data-size={size}
      className={cn(
        // min-height matches Select/Combobox per size (24 / 28 / 32 / 36) and
        // grows as chips wrap; radius 8 at xs/sm, 10 at default/lg. `relative`
        // so the toggle chevron can pin to the top-right (see below); left
        // padding tightens once chips are present, right side reserves space
        // for the chevron.
        "group/chips relative flex flex-wrap items-center gap-1 border border-input bg-card bg-clip-padding py-1 pl-4 text-sm transition-colors data-[size=xs]:min-h-6 data-[size=xs]:rounded-md data-[size=sm]:min-h-7 data-[size=sm]:rounded-md data-[size=default]:min-h-8 data-[size=default]:rounded-lg data-[size=lg]:min-h-9 data-[size=lg]:rounded-lg has-[[data-slot=combobox-chip-input]:focus-visible]:border-ring has-[[data-slot=combobox-chip-input]:focus-visible]:shadow-focus has-aria-invalid:border-destructive has-aria-invalid:shadow-focus has-data-[slot=combobox-chip]:pl-1 dark:bg-input/30 dark:has-aria-invalid:border-destructive/50",
        showTrigger ? "pr-8" : "pr-4",
        className,
      )}
      {...props}
    >
      {children}
      {showTrigger && (
        // Pinned to the top-right and sized to the first row, so it stays put
        // (aligned with the input row) as chips wrap to multiple lines (SW-2583).
        <ComboboxTriggerWithRef className="absolute top-0 right-1 flex shrink-0 items-center text-muted-foreground group-data-[size=xs]/chips:h-6 group-data-[size=sm]/chips:h-7 group-data-[size=default]/chips:h-8 group-data-[size=lg]/chips:h-9" />
      )}
    </ComboboxPrimitive.Chips>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxChipsWithRef = withRef("ComboboxChips", ComboboxChips);

function ComboboxChip({
  className,
  children,
  showRemove = true,
  ...props
}: ComboboxPrimitive.Chip.Props & {
  showRemove?: boolean;
}) {
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      className={cn(
        // Pill scales with the chips container (SW-2591): height / radius / text
        // step per group size; radius is concentric with the container (4/4/6/6).
        "flex w-fit items-center justify-center gap-1 bg-muted font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pr-0 group-data-[size=xs]/chips:h-4 group-data-[size=xs]/chips:rounded-[4px] group-data-[size=xs]/chips:px-1 group-data-[size=xs]/chips:text-[10px] group-data-[size=sm]/chips:h-5 group-data-[size=sm]/chips:rounded-[4px] group-data-[size=sm]/chips:px-1.5 group-data-[size=sm]/chips:text-[11px] group-data-[size=default]/chips:h-6 group-data-[size=default]/chips:rounded-[6px] group-data-[size=default]/chips:px-1.5 group-data-[size=default]/chips:text-xs group-data-[size=lg]/chips:h-7 group-data-[size=lg]/chips:rounded-[6px] group-data-[size=lg]/chips:px-2 group-data-[size=lg]/chips:text-sm",
        className,
      )}
      {...props}
    >
      {children}
      {showRemove && (
        <ComboboxPrimitive.ChipRemove
          aria-label="Remove"
          render={<Button variant="ghost" size="icon-xs" />}
          className="-ml-1 opacity-50 hover:opacity-100 group-data-[size=xs]/chips:size-3.5 group-data-[size=xs]/chips:[&>svg]:size-2.5 group-data-[size=sm]/chips:size-4 group-data-[size=sm]/chips:[&>svg]:size-3 group-data-[size=default]/chips:size-5 group-data-[size=default]/chips:[&>svg]:size-3.5 group-data-[size=lg]/chips:size-6 group-data-[size=lg]/chips:[&>svg]:size-3.5"
          data-slot="combobox-chip-remove"
        >
          <XIcon className="pointer-events-none" />
        </ComboboxPrimitive.ChipRemove>
      )}
    </ComboboxPrimitive.Chip>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxChipWithRef = withRef("ComboboxChip", ComboboxChip);

function ComboboxChipsInput({ className, ...props }: ComboboxPrimitive.Input.Props) {
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-chip-input"
      className={cn(
        "min-w-16 flex-1 outline-none group-has-data-[slot=combobox-chip]/chips:placeholder:text-transparent",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const ComboboxChipsInputWithRef = withRef("ComboboxChipsInput", ComboboxChipsInput);

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null);
}

export {
  Combobox,
  ComboboxInputWithRef as ComboboxInput,
  ComboboxContentWithRef as ComboboxContent,
  ComboboxListWithRef as ComboboxList,
  ComboboxItemWithRef as ComboboxItem,
  ComboboxGroupWithRef as ComboboxGroup,
  ComboboxLabelWithRef as ComboboxLabel,
  ComboboxCollection,
  ComboboxEmptyWithRef as ComboboxEmpty,
  ComboboxSeparatorWithRef as ComboboxSeparator,
  ComboboxChipsWithRef as ComboboxChips,
  ComboboxChipWithRef as ComboboxChip,
  ComboboxChipsInputWithRef as ComboboxChipsInput,
  ComboboxTriggerWithRef as ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
};
