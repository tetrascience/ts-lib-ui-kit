/**
 * Reach audit for the kit's reduced-motion fallback (UXT-484).
 *
 * `src/index.tailwind.css` suppresses motion under `prefers-reduced-motion`
 * for `[data-slot]` elements only, because kit CSS may not claim markup the
 * kit does not own. That makes "does this element carry `data-slot`?" the one
 * thing a contributor can get wrong: an `animate-*` or `transition-*` class on
 * an unmarked element keeps moving for users who asked it not to, and nothing
 * else in CI (axe included) can see it.
 *
 * `.storybook/vitest.setup.ts` runs this after every story, so each rendered
 * story is a test case. It reads computed styles, so it catches motion however
 * it was declared: a utility class, a CVA variant, a `.scss` rule or an inline
 * style.
 */
import { createElement } from "react";

import type { Decorator } from "@storybook/react-vite";

/**
 * The selector the fallback covers: `[data-slot]`, plus the kit's animated
 * utilities, which it selects by name (and `state-layer`, which handles the
 * setting inside its own `@utility`). Keep in step with `src/index.tailwind.css`.
 */
export const REDUCED_MOTION_REACH =
  "[data-slot], .ts-spin-pulse, .ts-bubble-confirm, .ts-border-pulse, .ts-border-shimmer, .state-layer";

/**
 * Subtrees the audit skips because the kit does not style them:
 * third-party widgets that honour `prefers-reduced-motion` on their own,
 * story-only scaffolding marked `data-motion-audit="ignore"`, and Storybook's
 * preview chrome.
 */
const IGNORED_SUBTREES = [
  // Sonner ships its own `prefers-reduced-motion` rule for the toaster.
  "[data-sonner-toaster]",
  // Monaco turns its animations off itself (`.monaco-reduce-motion`).
  ".monaco-editor",
  ".monaco-aria-container",
  '[data-motion-audit="ignore"]',
  // Storybook's own preview chrome (loader, error display, docs root).
  ".sb-wrapper",
  ".sb-preparing-story",
  ".sb-preparing-docs",
  ".sb-nopreview",
  ".sb-errordisplay",
  "#storybook-docs",
].join(", ");

const MAX_CLASS_PREVIEW = 140;

const PSEUDO_ELEMENTS = [null, "::before", "::after"] as const;

function hasMotion(style: CSSStyleDeclaration): boolean {
  if (style.display === "none") return false;
  if (style.animationName !== "none" && style.animationName !== "") return true;
  if (style.transitionProperty === "none") return false;
  return style.transitionDuration.split(",").some((duration) => Number.parseFloat(duration) > 0);
}

function describe(element: Element, pseudo: string | null): string {
  const classes = element.getAttribute("class")?.trim().replaceAll(/\s+/g, " ") ?? "";
  const shortClasses = classes.length > MAX_CLASS_PREVIEW ? `${classes.slice(0, MAX_CLASS_PREVIEW)}…` : classes;
  const owner = element.closest("[data-slot]")?.getAttribute("data-slot");
  const within = owner ? ` (inside data-slot="${owner}")` : "";
  return `<${element.tagName.toLowerCase()}${pseudo ?? ""} class="${shortClasses}">${within}`;
}

/**
 * Every element under `root` that animates or transitions but is not covered
 * by the reduced-motion fallback, described for a failure message.
 */
export function findMotionOutsideReach(root: ParentNode = document.body): string[] {
  const offenders = new Set<string>();

  for (const element of root.querySelectorAll("*")) {
    if (element.matches(REDUCED_MOTION_REACH) || element.closest(IGNORED_SUBTREES)) continue;

    for (const pseudo of PSEUDO_ELEMENTS) {
      const style = getComputedStyle(element, pseudo);
      // A pseudo-element with no generated content is not rendered.
      if (pseudo && (style.content === "none" || style.content === "normal")) continue;
      if (hasMotion(style)) offenders.add(describe(element, pseudo));
    }
  }

  return [...offenders];
}

/**
 * Story decorator for pages built from story-only markup (the Foundations
 * token tables, the icon gallery): their hover transitions belong to the docs
 * page, not to a kit component, so the audit has nothing to say about them.
 */
export const ignoreMotionAudit: Decorator = (Story) =>
  createElement("div", { "data-motion-audit": "ignore", style: { display: "contents" } }, createElement(Story));
