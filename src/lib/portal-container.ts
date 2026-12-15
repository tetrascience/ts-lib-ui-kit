import * as React from "react";

/**
 * The content element of the overlay (Dialog, Sheet, AlertDialog, Popover) a nested Base UI popup
 * sits in, or `null` outside one. The popup portals into it so it stacks with that overlay and
 * Radix's scroll lock treats it as inside the modal (UXT-447).
 */
export const PortalContainerContext = React.createContext<HTMLElement | null>(null);

/**
 * Wraps an overlay's `onEscapeKeyDown` so Escape closes an open Combobox list inside it first.
 * Radix handles Escape on the document before Base UI sees it, and only skips the dismiss when
 * the event is default-prevented.
 */
export function guardEscapeKeyDown(
  container: HTMLElement | null,
  onEscapeKeyDown?: (event: KeyboardEvent) => void,
): (event: KeyboardEvent) => void {
  return (event) => {
    onEscapeKeyDown?.(event);
    if (container?.querySelector('[data-slot="combobox-content"][data-open]')) event.preventDefault();
  };
}
