import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { useComposedRefs } from "@/lib/compose-refs";
import { guardEscapeKeyDown, PortalContainerContext } from "@/lib/portal-container";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

function AlertDialog({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />;
}

function AlertDialogTrigger({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>) {
  return <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />;
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogTriggerWithRef = withRef("AlertDialogTrigger", AlertDialogTrigger);

function AlertDialogPortal({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />;
}

function AlertDialogOverlay({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogOverlayWithRef = withRef("AlertDialogOverlay", AlertDialogOverlay);

function AlertDialogContent({
  className,
  size = "default",
  children,
  ref,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  size?: "default" | "sm";
}) {
  const [container, setContainer] = React.useState<HTMLElement | null>(null);
  const composedRef = useComposedRefs(setContainer, ref);
  return (
    <AlertDialogPortal>
      <AlertDialogOverlayWithRef />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        data-size={size}
        className={cn(
          "group/alert-dialog-content fixed top-1/2 left-1/2 z-50 grid w-full -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-background p-4 ring-1 ring-foreground/10 duration-100 outline-none data-[size=default]:max-w-xs data-[size=sm]:max-w-xs data-[size=default]:sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        ref={composedRef}
        onEscapeKeyDown={guardEscapeKeyDown(container, onEscapeKeyDown)}
        {...props}
      >
        <PortalContainerContext.Provider value={container}>{children}</PortalContainerContext.Provider>
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogContentWithRef = withRef("AlertDialogContent", AlertDialogContent);

function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        "grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogHeaderWithRef = withRef("AlertDialogHeader", AlertDialogHeader);

function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogFooterWithRef = withRef("AlertDialogFooter", AlertDialogFooter);

function AlertDialogMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-media"
      className={cn(
        "mb-2 inline-flex size-10 items-center justify-center rounded-md bg-muted sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-6",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogMediaWithRef = withRef("AlertDialogMedia", AlertDialogMedia);

function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn(
        "text-base font-medium sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogTitleWithRef = withRef("AlertDialogTitle", AlertDialogTitle);

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn(
        "text-sm text-balance text-muted-foreground md:text-pretty *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogDescriptionWithRef = withRef("AlertDialogDescription", AlertDialogDescription);

function AlertDialogAction({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button variant={variant} size={size} asChild>
      <AlertDialogPrimitive.Action data-slot="alert-dialog-action" className={cn(className)} {...props} />
    </Button>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogActionWithRef = withRef("AlertDialogAction", AlertDialogAction);

function AlertDialogCancel({
  className,
  variant = "outline",
  size = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button variant={variant} size={size} asChild>
      <AlertDialogPrimitive.Cancel data-slot="alert-dialog-cancel" className={cn(className)} {...props} />
    </Button>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AlertDialogCancelWithRef = withRef("AlertDialogCancel", AlertDialogCancel);

export {
  AlertDialog,
  AlertDialogActionWithRef as AlertDialogAction,
  AlertDialogCancelWithRef as AlertDialogCancel,
  AlertDialogContentWithRef as AlertDialogContent,
  AlertDialogDescriptionWithRef as AlertDialogDescription,
  AlertDialogFooterWithRef as AlertDialogFooter,
  AlertDialogHeaderWithRef as AlertDialogHeader,
  AlertDialogMediaWithRef as AlertDialogMedia,
  AlertDialogOverlayWithRef as AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitleWithRef as AlertDialogTitle,
  AlertDialogTriggerWithRef as AlertDialogTrigger,
};
