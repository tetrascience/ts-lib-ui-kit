import { useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function reducedMotionQuery(): MediaQueryList | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
  return window.matchMedia(REDUCED_MOTION_QUERY);
}

function subscribe(onChange: () => void): () => void {
  const query = reducedMotionQuery();
  if (!query) return () => {};
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether the user has asked the system for less motion, read at call time.
 *
 * For motion CSS cannot reach, in code that runs outside render: an imperative
 * scroll, a carousel jump, a chart transition. Returns `false` where there is
 * no `matchMedia` (server rendering, older test environments).
 *
 * @example
 * ```ts
 * element.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
 * ```
 */
export function prefersReducedMotion(): boolean {
  return reducedMotionQuery()?.matches ?? false;
}

const getServerSnapshot = () => false;

/**
 * Tracks the user's `prefers-reduced-motion` setting and re-renders when it
 * changes.
 *
 * CSS animations and transitions on kit elements are already suppressed by the
 * stylesheet. Use this for the motion a stylesheet cannot reach: JS-driven
 * animation (`motion/react`), smooth scrolling, autoplay.
 *
 * @example
 * ```tsx
 * const reduceMotion = usePrefersReducedMotion();
 * return <StickToBottom resize={reduceMotion ? "instant" : "smooth"} />;
 * ```
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, getServerSnapshot);
}
