import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { auditKit, auditSource, formatViolation, isDescendantVariant, isMotionUtility } from "../audit-reduced-motion";

const audit = (code: string) =>
  auditSource("fixture.tsx", code).map(({ kind, tag, tokens }) => ({ kind, tag, tokens }));

describe("isMotionUtility", () => {
  it("recognises animation and transition utilities, and their off switches", () => {
    for (const utility of [
      "animate-spin",
      "animate-in",
      "animate-[ts-shimmer_2s_linear]",
      "transition",
      "transition-colors",
      "transition-[width]",
      "!transition-all",
    ]) {
      expect(isMotionUtility(utility), utility).toBe(true);
    }
    for (const utility of [
      "animate-none",
      "transition-none",
      "duration-200",
      "ease-out",
      "fade-in-0",
      "translate-x-1",
    ]) {
      expect(isMotionUtility(utility), utility).toBe(false);
    }
  });
});

describe("isDescendantVariant", () => {
  it("separates variants that restyle children from ones that restyle the element", () => {
    for (const variant of ["*", "**", "[&_svg]", "[&>svg]", "[&~*]", "[.group_&]"]) {
      expect(isDescendantVariant(variant), variant).toBe(true);
    }
    for (const variant of [
      "hover",
      "before",
      "data-[state=open]",
      "[&:hover]",
      "[&[data-open]]",
      "group-hover/sort",
      "[@media(hover:hover)]",
    ]) {
      expect(isDescendantVariant(variant), variant).toBe(false);
    }
  });
});

describe("auditSource", () => {
  it("flags a host element that animates without a data-slot", () => {
    expect(audit(`const X = () => <span className="size-2 animate-pulse" />;`)).toEqual([
      { kind: "missing-data-slot", tag: "span", tokens: ["animate-pulse"] },
    ]);
  });

  it("reads classes through cn(), conditionals, arrays and template strings", () => {
    const code = `
      const X = ({ open, className }) => (
        <>
          <div className={cn("flex", open && "transition-opacity", className)} />
          <div className={cn(["p-1", "data-[state=open]:animate-in"])} />
          <div className={\`grid \${open ? "x" : "y"} before:transition-all\`} />
        </>
      );`;
    expect(audit(code).map((violation) => violation.tokens)).toEqual([
      ["transition-opacity"],
      ["data-[state=open]:animate-in"],
      ["before:transition-all"],
    ]);
  });

  it("accepts the same elements once they carry data-slot", () => {
    const code = `
      const X = () => (
        <>
          <span data-slot="dot" className="animate-pulse" />
          <div data-slot="panel" className={cn("transition-[width] duration-200")} {...props} />
        </>
      );`;
    expect(audit(code)).toEqual([]);
  });

  it("ignores elements with no motion, and motion switched off", () => {
    expect(audit(`const X = () => <div className="flex duration-200 transition-none animate-none" />;`)).toEqual([]);
  });

  it("does not trust third-party components to add a data-slot", () => {
    const code = `
      import { Loader2Icon } from "lucide-react";
      import { Dialog as DialogPrimitive } from "radix-ui";
      const X = () => (
        <>
          <Loader2Icon className="animate-spin" />
          <DialogPrimitive.Overlay className="data-open:animate-in" />
        </>
      );`;
    expect(audit(code).map((violation) => violation.tag)).toEqual(["Loader2Icon", "DialogPrimitive.Overlay"]);
  });

  it("trusts kit components and components declared in the file to own a data-slot element", () => {
    const code = `
      import { Button } from "@/components/ui/button";
      import { Row } from "./Row";
      function Local(props) { return <div data-slot="local" {...props} />; }
      const Arrow = (props) => <div data-slot="arrow" {...props} />;
      const ArrowWithRef = withRef("Arrow", Arrow);
      const X = () => (
        <>
          <Button className="transition-all" />
          <Row className="transition-colors" />
          <Local className="animate-pulse" />
          <ArrowWithRef className="animate-pulse" />
        </>
      );`;
    expect(audit(code)).toEqual([]);
  });

  it("does not trust an alias for a host element", () => {
    const code = `
      const X = ({ asChild }) => {
        const Comp = asChild ? Slot.Root : "button";
        return <Comp className="transition-colors" />;
      };`;
    expect(audit(code)).toEqual([{ kind: "missing-data-slot", tag: "Comp", tokens: ["transition-colors"] }]);
  });

  it("lets the only child of an asChild kit component inherit its data-slot", () => {
    const code = `
      import { CollapsibleTrigger } from "@/components/ui/collapsible";
      const X = ({ children }) => (
        <>
          <CollapsibleTrigger asChild>
            <button className="transition-colors" />
          </CollapsibleTrigger>
          <CollapsibleTrigger asChild>{children ?? <button className="transition-colors" />}</CollapsibleTrigger>
          <CollapsibleTrigger>
            <button className="transition-colors" />
          </CollapsibleTrigger>
        </>
      );`;
    expect(audit(code)).toHaveLength(1);
  });

  it("flags motion pushed onto descendants, even from an element with data-slot", () => {
    const code = `const X = () => <div data-slot="row" className="[&_svg]:transition-transform *:animate-pulse" />;`;
    expect(audit(code)).toEqual([
      { kind: "descendant-variant", tag: "div", tokens: ["[&_svg]:transition-transform", "*:animate-pulse"] },
    ]);
  });

  it("reports where the element is", () => {
    const [violation] = auditSource("src/x.tsx", `const X = () => (\n  <i className="animate-spin" />\n);`);
    expect(violation.line).toBe(2);
    expect(formatViolation(violation)).toContain("src/x.tsx:2 <i> has motion (animate-spin) but no data-slot");
  });
});

describe("the kit", () => {
  it("has no animated element outside the reduced-motion fallback's reach", () => {
    const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../src");
    expect(auditKit(srcDir).map((violation) => formatViolation(violation))).toEqual([]);
  });
});
