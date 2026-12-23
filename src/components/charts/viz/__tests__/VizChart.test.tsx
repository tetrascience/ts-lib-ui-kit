import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MIN_PLOT_HEIGHT, VizChart, plotHeightIn } from "../VizChart";

import type { VizChartProps } from "../VizChart";
import type { ChartSpec } from "@tetrascience-npm/ts-lib-viz/core";
import type { Root } from "react-dom/client";

import { loadViz } from "@/components/charts/viz/viz-loader";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The real <Viz> cannot mount under jsdom (see LinePlot.test.tsx), and jsdom lays nothing out.
// The stub records the spec it is handed, and the figure reports the height Viz would give it:
// the plot height from that spec plus a headline and legend of `layout.extra` pixels.
const viz = vi.hoisted(() => ({ specs: [] as ChartSpec[] }));
vi.mock("@tetrascience-npm/ts-lib-viz/react", () => ({
  Viz: ({ spec }: { spec: ChartSpec }) => {
    viz.specs.push(spec);
    return <div data-viz-stub="" />;
  },
}));

const layout = { extra: 0 };
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");

beforeAll(async () => {
  await loadViz();
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.hasAttribute("data-ts-chart-plot")) return 0;
      return (viz.specs.at(-1)?.height ?? 0) + layout.extra;
    },
  });
});

afterAll(() => {
  if (offsetHeight) Object.defineProperty(HTMLElement.prototype, "offsetHeight", offsetHeight);
});

const roots: { root: Root; container: HTMLElement }[] = [];
const spec: ChartSpec = { layers: [{ kind: "line", aes: { x: "x", y: "y" } }] };

async function render(props: Partial<VizChartProps>) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => {
    root.render(<VizChart spec={spec} data={[{ x: 1, y: 2 }]} {...props} />);
  });
}

beforeEach(() => {
  viz.specs.length = 0;
  layout.extra = 0;
});

afterEach(() => {
  for (const { root, container } of roots.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

describe("plotHeightIn", () => {
  it("takes the headline and legend off the chart's height", () => {
    expect(plotHeightIn(400, 40)).toBe(360);
  });

  it("works in whole pixels, so a fractional height settles", () => {
    expect(plotHeightIn(400.5, 32)).toBe(369);
  });

  it("keeps a minimum plot when the headline and legend outgrow the box", () => {
    expect(plotHeightIn(60, 90)).toBe(MIN_PLOT_HEIGHT);
  });
});

describe("VizChart height", () => {
  it("hands Viz the stated height when nothing is drawn around the plot", async () => {
    await render({ height: 400 });
    expect(viz.specs.at(-1)?.height).toBe(400);
  });

  it("takes a 40px headline off a stated height of 400", async () => {
    layout.extra = 40;
    await render({ height: 400 });
    expect(viz.specs.at(-1)?.height).toBe(360);
  });

  it("never hands Viz a plot of no height", async () => {
    layout.extra = 90;
    await render({ height: 60 });
    expect(viz.specs.at(-1)?.height).toBe(MIN_PLOT_HEIGHT);
  });

  it("reports the plot height it settles on", async () => {
    layout.extra = 40;
    const onPlotHeight = vi.fn();
    await render({ height: 400, onPlotHeight });
    expect(onPlotHeight).toHaveBeenLastCalledWith(360);
  });
});

describe("VizChart filling its parent", () => {
  type Observed = { element: Element; notify: (height: number) => void };
  const observed: Observed[] = [];

  beforeEach(() => {
    observed.length = 0;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(element: Element) {
          const notify = (height: number) =>
            this.callback([{ contentRect: { width: 100, height } } as ResizeObserverEntry], this as never);
          observed.push({ element, notify });
        }
        disconnect() {}
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const resize = async (element: Element, property: "clientHeight" | "offsetHeight", height: number) => {
    Object.defineProperty(element, property, { configurable: true, value: height });
    await act(async () => {
      for (const entry of observed) if (entry.element === element) entry.notify(height);
    });
  };

  it("rechecks the parent when the chart's own height changes", async () => {
    await render({});
    const box = document.querySelector("[data-ts-chart-box]")!;
    const flow = box.firstElementChild!;

    await resize(flow, "offsetHeight", 352);
    await resize(box, "clientHeight", 352);
    expect(flow.className).not.toContain("absolute");

    await resize(flow, "offsetHeight", 320);
    expect(flow.className).toContain("absolute");
  });
});
