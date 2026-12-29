/**
 * Play-function helpers for stories that prove the kit honours
 * `prefers-reduced-motion` (UXT-484).
 *
 * The setting is a browser-level media feature, so a story cannot turn it on
 * for itself. Under the Vitest runner, `.storybook/vitest.setup.ts` installs
 * a hook that emulates it over the Chrome DevTools Protocol and clears it after
 * each test. In the Storybook UI there is no such hook, and the assertions
 * only mean something when the viewer's own system asks for reduced motion.
 */
import { expect } from "storybook/test";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** The fallback's "instant" is 0.01ms; anything up to a millisecond counts. */
const MAX_INSTANT_SECONDS = 0.001;

declare global {
  /** Installed by `.storybook/vitest.setup.ts`; absent in the Storybook UI. */
  var __tsEmulateReducedMotion: ((reduce: boolean) => Promise<void>) | undefined;
}

/**
 * Turns reduced motion on for the current test and reports whether it is in
 * effect. Call it from a story's `beforeEach`, so the story first renders with
 * the setting already on, and again at the top of `play`:
 *
 * ```ts
 * beforeEach: async () => {
 *   await emulateReducedMotion();
 * },
 * play: async ({ canvasElement }) => {
 *   if (!(await emulateReducedMotion())) return; // Storybook UI, motion allowed
 *   …
 * },
 * ```
 *
 * Under the test runner it never returns `false`: if emulation did not take,
 * it throws, so a broken hook cannot turn these stories into silent passes.
 */
export async function emulateReducedMotion(): Promise<boolean> {
  const emulate = globalThis.__tsEmulateReducedMotion;
  if (!emulate) return window.matchMedia(REDUCED_MOTION_QUERY).matches;

  await emulate(true);
  if (!window.matchMedia(REDUCED_MOTION_QUERY).matches) {
    throw new Error("prefers-reduced-motion emulation did not take effect; these stories would assert nothing.");
  }
  return true;
}

function longestSeconds(durations: string): number {
  return Math.max(...durations.split(",").map((duration) => Number.parseFloat(duration) || 0));
}

/** Asserts that neither an animation nor a transition on `element` takes perceptible time. */
export async function expectNoPerceptibleMotion(element: Element, pseudo?: "::before" | "::after") {
  const style = getComputedStyle(element, pseudo);
  if (style.animationName !== "none") {
    await expect(longestSeconds(style.animationDuration)).toBeLessThanOrEqual(MAX_INSTANT_SECONDS);
    await expect(style.animationIterationCount).toBe("1");
  }
  if (style.transitionProperty !== "none") {
    await expect(longestSeconds(style.transitionDuration)).toBeLessThanOrEqual(MAX_INSTANT_SECONDS);
  }
}
