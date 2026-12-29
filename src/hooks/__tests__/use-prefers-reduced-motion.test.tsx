import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { prefersReducedMotion, usePrefersReducedMotion } from "../use-prefers-reduced-motion";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = () => void;

/** A controllable `matchMedia` for the reduced-motion query. */
function stubMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches: initial,
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  };
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    matchMedia,
    listeners,
    set(matches: boolean) {
      query.matches = matches;
      for (const listener of listeners) listener();
    },
  };
}

function Probe() {
  return <output>{usePrefersReducedMotion() ? "reduce" : "no-preference"}</output>;
}

describe("prefersReducedMotion", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the reduced-motion media query", () => {
    const media = stubMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(media.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");

    media.set(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("is false where matchMedia does not exist", () => {
    vi.stubGlobal("matchMedia");
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("usePrefersReducedMotion", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows the setting as it changes and unsubscribes on unmount", () => {
    const media = stubMatchMedia(false);
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<Probe />));
    expect(container.textContent).toBe("no-preference");

    act(() => media.set(true));
    expect(container.textContent).toBe("reduce");

    act(() => root.unmount());
    expect(media.listeners.size).toBe(0);
  });
});
