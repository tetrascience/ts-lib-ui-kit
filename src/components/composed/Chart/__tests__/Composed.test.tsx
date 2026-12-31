import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Chart } from "../Chart";
import { buildComposedSpec, composeLayers } from "../kinds/Composed";

import type { ChartProps } from "../Chart";
import type { ChartSpec, VizData } from "@tetrascience-npm/ts-lib-viz/core";
import type { Root } from "react-dom/client";

import * as vizLoader from "@/components/charts/viz/viz-loader";
import { CHART_COLORS } from "@/utils/colors";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The real <Viz> cannot mount under this jsdom project (see the chart unit tests),
// so capture the spec and rows each chart hands to it.
interface VizCall {
  spec: ChartSpec;
  data: VizData;
}
const viz = vi.hoisted(() => ({ calls: [] as VizCall[] }));
vi.mock("@tetrascience-npm/ts-lib-viz/react", () => ({
  Viz: (props: VizCall) => {
    viz.calls.push(props);
    return <div data-viz-stub="" />;
  },
}));

const roots: Root[] = [];

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(element);
  });
}

const lastSpec = (): ChartSpec => viz.calls[viz.calls.length - 1].spec;

beforeAll(async () => {
  await vizLoader.loadViz();
});

beforeEach(() => {
  // jsdom lays nothing out. A parent with a height keeps each chart to the one draw a browser gives it.
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
});

afterEach(() => {
  act(() => roots.forEach((root) => root.unmount()));
  roots.length = 0;
  document.body.innerHTML = "";
  viz.calls.length = 0;
  vi.restoreAllMocks();
});

const plates = [1, 2, 3];
const bars: ChartProps = {
  type: "bar",
  dataSeries: [{ name: "Compounds screened", x: plates, y: [350, 348, 352] }],
  yTitle: "Compounds",
  y2Title: "Hit rate (%)",
};
const rateLine = { type: "line", dataSeries: [{ name: "Hit rate", x: plates, y: [3, 2, 4] }] } as const;

describe("composeLayers", () => {
  it("continues colours through CHART_COLORS across layers, and lets a series' own colour win", () => {
    const { colors } = composeLayers([
      { type: "bar", dataSeries: [{ name: "A", x: [1], y: [1] }] },
      {
        type: "line",
        dataSeries: [
          { name: "B", x: [1], y: [1] },
          { name: "C", x: [1], y: [1], color: "#123456" },
        ],
      },
      { type: "scatter", dataSeries: { name: "D", x: [1], y: [1] } },
    ]);
    expect(colors).toEqual({ A: CHART_COLORS[0], B: CHART_COLORS[1], C: "#123456", D: CHART_COLORS[3] });
  });

  it("counts a name repeated in another layer, so the legend lists each series once", () => {
    const { layers, colors } = composeLayers([
      { type: "bar", dataSeries: [{ name: "Hits", x: [1], y: [5] }] },
      { type: "line", dataSeries: [{ name: "Hits", x: [1], y: [6] }] },
    ]);
    expect(Object.keys(colors)).toEqual(["Hits", "Hits (2)"]);
    expect(layers[0].rows.map((row) => row.series)).toEqual(["Hits"]);
    expect(layers[1].rows.map((row) => row.series)).toEqual(["Hits (2)"]);
  });

  it("keeps each layer's rows apart and gives the chart every row", () => {
    const { layers, rows } = composeLayers([
      { type: "bar", dataSeries: [{ name: "A", x: [1, 2], y: [1, 2] }] },
      { type: "scatter", dataSeries: [{ name: "B", x: [1, 2, 3], y: [1, 2, 3] }] },
    ]);
    expect(layers.map((layer) => layer.rows.length)).toEqual([2, 3]);
    expect(rows).toHaveLength(5);
  });
});

describe("buildComposedSpec", () => {
  const spec = (layers: Parameters<typeof composeLayers>[0], y2Title?: string) =>
    buildComposedSpec(composeLayers(layers), { yTitle: "Left", y2Title });

  it("draws the layers in order, each geom reading its own layer's rows", () => {
    const built = spec([bars as never, rateLine, { type: "scatter", dataSeries: [{ name: "S", x: [1], y: [1] }] }]);
    expect(built.layers.map((layer) => layer.kind)).toEqual(["bar", "line", "point"]);
    expect(built.layers.map((layer) => layer.data?.length)).toEqual([3, 3, 1]);
  });

  it("leaves a shared-axis chart with no second scale, and ignores y2Title", () => {
    const built = spec([bars as never, rateLine], "Ignored");
    expect(built.layers.every((layer) => layer.axis === undefined)).toBe(true);
    expect(built.scales?.y2).toBeUndefined();
  });

  it("reads the second scale from every geom of a y2 layer, and titles it", () => {
    const built = spec([bars as never, { ...rateLine, variant: "lines+markers", axis: "y2" }], "Hit rate (%)");
    expect(built.layers.map((layer) => [layer.kind, layer.axis])).toEqual([
      ["bar", undefined],
      ["line", "y2"],
      ["point", "y2"],
    ]);
    expect(built.scales?.y?.title).toBe("Left");
    expect(built.scales?.y2?.title).toBe("Hit rate (%)");
  });

  it("gives the legend one entry per series: a layer's second geom stays out of it", () => {
    const built = spec([
      { type: "area", dataSeries: [{ name: "Band", x: plates, y: [1, 2, 3] }] },
      { ...rateLine, variant: "lines+markers+error_bars" },
    ]);
    expect(built.layers.map((layer) => [layer.kind, layer.showLegend])).toEqual([
      ["ribbon", undefined],
      ["line", false],
      ["line", undefined],
      ["point", false],
      ["errorbar", false],
    ]);
  });

  it("names each series' colour, for the line and for the fill", () => {
    const built = spec([bars as never, rateLine]);
    const expected = { "Compounds screened": CHART_COLORS[0], "Hit rate": CHART_COLORS[1] };
    expect(built.scales?.color?.values).toEqual(expected);
    expect(built.scales?.fill?.values).toEqual(expected);
  });

  it("maps a bar layer's variant to its position", () => {
    const built = spec([rateLine, { type: "bar", variant: "stack", dataSeries: [{ name: "B", x: [1], y: [1] }] }]);
    expect(built.layers[1].position).toBe("stack");
  });
});

describe("Chart with layers", () => {
  it("draws the chart and its layers as one plot", async () => {
    await render(<Chart {...bars} layers={[{ ...rateLine, axis: "y2" }]} title="Hit rate per plate" />);
    expect(viz.calls).toHaveLength(1);
    expect(lastSpec().headline).toBe("Hit rate per plate");
    expect(lastSpec().layers.map((layer) => layer.kind)).toEqual(["bar", "line"]);
    expect(lastSpec().scales?.y2?.title).toBe("Hit rate (%)");
  });

  it("draws a chart with no layers, or an empty list, exactly as before", async () => {
    await render(<Chart type="bar" dataSeries={[{ name: "A", x: [1], y: [1] }]} />);
    const plain = lastSpec();
    await render(<Chart type="bar" dataSeries={[{ name: "A", x: [1], y: [1] }]} layers={[]} />);
    expect(lastSpec()).toEqual(plain);
    expect(plain.layers.some((layer) => layer.data !== undefined)).toBe(false);
  });

  it("draws the chart alone and logs an error on a ts-lib-viz too old for layers", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(vizLoader, "vizDrawsLayers").mockReturnValue(false);
    await render(<Chart {...bars} layers={[{ ...rateLine, axis: "y2" }]} />);
    expect(lastSpec().layers.map((layer) => layer.kind)).toEqual(["bar"]);
    expect(lastSpec().scales?.y2).toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("needs @tetrascience-npm/ts-lib-viz 0.3.0 or later"));
  });

  it("rejects layers where they cannot be drawn, at the type level", () => {
    const pie = { name: "Share", labels: ["A"], values: [1] };
    const elements = [
      // @ts-expect-error a pie draws alone
      <Chart key="pie" type="pie" dataSeries={pie} layers={[rateLine]} />,
      // @ts-expect-error a pie has no second axis
      <Chart key="title" type="pie" dataSeries={pie} y2Title="Rate" />,
      // @ts-expect-error a histogram is not a layer type
      <Chart key="layer" {...bars} layers={[{ type: "histogram", dataSeries: [{ name: "H", x: [1] }] }]} />,
      // @ts-expect-error a layer reads "y" or "y2"
      <Chart key="axis" {...bars} layers={[{ ...rateLine, axis: "y3" }]} />,
    ];
    expect(elements).toHaveLength(4);
  });
});
