import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import * as React from "react";

import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

function Accordion({ className, ...props }: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      className={cn("flex w-full flex-col rounded-lg border", className)}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AccordionWithRef = withRef("Accordion", Accordion);

function AccordionItem({ className, ...props }: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("not-first:border-t px-3", className)}
      {...props}
    />
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AccordionItemWithRef = withRef("AccordionItem", AccordionItem);

function AccordionTrigger({
  className,
  children,
  iconPosition = "end",
  align = "start",
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger> & {
  iconPosition?: "start" | "end";
  align?: "start" | "center";
}) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          "group/accordion-trigger relative flex flex-1 items-start justify-between rounded-lg border border-transparent py-2.5 text-left text-sm font-medium transition-all outline-none hover:bg-accent focus-visible:border-ring focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ml-auto **:data-[slot=accordion-trigger-icon]:size-4 **:data-[slot=accordion-trigger-icon]:text-muted-foreground",
          iconPosition === "start" &&
            "justify-start gap-1.5 **:data-[slot=accordion-trigger-icon]:order-first **:data-[slot=accordion-trigger-icon]:ml-0",
          align === "center" && "items-center",
          className,
        )}
        {...props}
      >
        {children}
        <ChevronDownIcon
          data-slot="accordion-trigger-icon"
          className="pointer-events-none shrink-0 group-aria-expanded/accordion-trigger:hidden"
        />
        <ChevronUpIcon
          data-slot="accordion-trigger-icon"
          className="pointer-events-none hidden shrink-0 group-aria-expanded/accordion-trigger:inline"
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AccordionTriggerWithRef = withRef("AccordionTrigger", AccordionTrigger);

function AccordionContent({ className, children, ...props }: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className="overflow-hidden text-sm data-open:animate-accordion-down data-closed:animate-accordion-up"
      {...props}
    >
      <div
        className={cn(
          "h-(--radix-accordion-content-height) pt-0 pb-2.5 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
          className,
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Content>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const AccordionContentWithRef = withRef("AccordionContent", AccordionContent);

export {
  AccordionWithRef as Accordion,
  AccordionItemWithRef as AccordionItem,
  AccordionTriggerWithRef as AccordionTrigger,
  AccordionContentWithRef as AccordionContent,
};
