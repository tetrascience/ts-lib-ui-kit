import { Canvas, Markdown, Source, Title } from "@storybook/addon-docs/blocks";
import { expect, waitFor, within } from "storybook/test";

import { expectChartFitsItsBox } from "../../../../.storybook/chart-assertions";

import { Chart } from "./Chart";

import type { Meta, StoryObj } from "@storybook/react-vite";

/**
 * A `line`, `area`, `bar` or `scatter` chart takes more layers of those four types through
 * `layers`. Each example below is one `Chart`.
 */
const meta: Meta<typeof Chart> = {
  title: "Data Viz/Chart/Composition",
  component: Chart,
  parameters: {
    layout: "padded",
    docs: { page: CompositionPage },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof Chart>;

// A screening run of eight plates, the HTS Hit Finder "Data Overview" case.
const plates = [1, 2, 3, 4, 5, 6, 7, 8];
const plateNames = ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08"];
const screened = [352, 348, 350, 344, 352, 339, 351, 347];
const hits = [12, 9, 15, 7, 11, 18, 6, 10];
const confirmed = [9, 7, 11, 6, 8, 13, 5, 8];
const rollingMean = [10.5, 12, 10.3, 11, 12, 11.7, 11.3, 8];
const hitRate = [3.4, 2.6, 4.3, 2, 3.1, 5.3, 1.7, 2.9];

// A dose-response series: readings at eight doses and the curve fitted through them.
const dose = [1, 2, 3, 4, 5, 6, 7, 8];
const inhibition = [4, 9, 21, 38, 61, 80, 90, 96];
const fitDose = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8];
const fitted = [3.5, 5.6, 8.8, 13.6, 20.4, 29.5, 40.5, 52.5, 64.2, 74.4, 82.6, 88.6, 92.7, 95.4, 97.2];

// A signal trace: the highest reading across replicates at each time point, and their mean.
const seconds = [0, 10, 20, 30, 40, 50, 60, 70];
const envelope = [14, 22, 35, 48, 52, 47, 38, 30];
const mean = [10, 17, 27, 39, 44, 40, 31, 24];

const bars = (canvasElement: HTMLElement) => canvasElement.querySelectorAll('[data-geom="bar"]');
const lines = (canvasElement: HTMLElement) => canvasElement.querySelectorAll('svg[data-viz-panel] path[fill="none"]');
const rightAxis = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-viz-axis="y2"]');

/**
 * The chart you already have stays as it is, and `layers` adds to it. Here a bar chart of hits per
 * plate carries a line of the rolling mean. Both read the same y axis, which is the default.
 */
export const BarAndLine: Story = {
  args: {
    type: "bar",
    title: "Hits per plate",
    dataSeries: [{ name: "Hits", x: plates, y: hits }],
    xTitle: "Plate",
    yTitle: "Hits",
    xTickText: plateNames,
    height: 360,
    layers: [{ type: "line", dataSeries: [{ name: "Rolling mean (3 plates)", x: plates, y: rollingMean }] }],
  } as Story["args"],
  parameters: {
    docs: {
      source: {
        language: "tsx",
        code: `<Chart
  type="bar"
  title="Hits per plate"
  dataSeries={[{ name: "Hits", x: plates, y: hits }]}
  xTitle="Plate"
  yTitle="Hits"
  xTickText={plateNames}
  height={360}
  layers={[{ type: "line", dataSeries: [{ name: "Rolling mean (3 plates)", x: plates, y: rollingMean }] }]}
/>`,
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Both layers render on one chart", async () => {
      await waitFor(() => {
        expect(canvas.getByText("Hits per plate")).toBeInTheDocument();
        expect(bars(canvasElement)).toHaveLength(plates.length);
      });
      expect(canvasElement.querySelectorAll("svg[data-viz-panel]")).toHaveLength(1);
      expect(lines(canvasElement)).toHaveLength(1);
    });
    await step("The layers share the left axis, so no right axis is drawn", async () => {
      expect(rightAxis(canvasElement)).toBeNull();
    });
    await step("The legend labels each layer once", async () => {
      expect(canvas.getAllByText("Hits")).toHaveLength(2); // The y axis title and the legend entry.
      expect(canvas.getAllByText("Rolling mean (3 plates)")).toHaveLength(1);
    });
    await step("The chart fits its box", async () => {
      await expectChartFitsItsBox(canvasElement);
    });
  },
};

/**
 * A layer that states `axis: "y2"` reads a second y axis on the right, titled by `y2Title`. Use it
 * when the two measures have different units, as a count and a percentage do.
 */
export const SecondAxis: Story = {
  args: {
    type: "bar",
    title: "Hit rate per plate",
    dataSeries: [{ name: "Compounds screened", x: plates, y: screened }],
    xTitle: "Plate",
    yTitle: "Compounds",
    y2Title: "Hit rate (%)",
    xTickText: plateNames,
    height: 360,
    layers: [
      {
        type: "line",
        variant: "lines+markers",
        dataSeries: [{ name: "Hit rate", x: plates, y: hitRate }],
        axis: "y2",
      },
    ],
  } as Story["args"],
  parameters: {
    docs: {
      source: {
        language: "tsx",
        code: `<Chart
  type="bar"
  title="Hit rate per plate"
  dataSeries={[{ name: "Compounds screened", x: plates, y: screened }]}
  xTitle="Plate"
  yTitle="Compounds"
  y2Title="Hit rate (%)"
  xTickText={plateNames}
  height={360}
  layers={[
    { type: "line", variant: "lines+markers", dataSeries: [{ name: "Hit rate", x: plates, y: hitRate }], axis: "y2" },
  ]}
/>`,
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("Both layers render on one chart", async () => {
      await waitFor(() => {
        expect(canvas.getByText("Hit rate per plate")).toBeInTheDocument();
        expect(bars(canvasElement)).toHaveLength(plates.length);
      });
      expect(lines(canvasElement)).toHaveLength(1);
      expect(canvasElement.querySelector('[data-geom="points"]')).toBeInTheDocument();
    });
    await step("The right axis renders with its own ticks and its title", async () => {
      const axis = rightAxis(canvasElement);
      expect(axis).toBeInTheDocument();
      // The left axis counts compounds in hundreds. The right axis ticks in the rate's own units.
      expect(canvas.getByText("300")).toBeInTheDocument();
      expect(within(axis as HTMLElement).getByText("5.0")).toBeInTheDocument();
      expect(canvas.getByText("Compounds")).toBeInTheDocument();
      expect(canvas.getByText("Hit rate (%)")).toBeInTheDocument();
    });
    await step("The line is drawn against the right scale, not the left", async () => {
      // Against the left scale a rate under 6 would lie flat on the baseline of a 0 to 350 axis.
      const line = lines(canvasElement)[0].getBoundingClientRect();
      const panel = canvasElement.querySelector("svg[data-viz-panel]")!.getBoundingClientRect();
      expect(line.height).toBeGreaterThan(panel.height / 2);
    });
    await step("The legend labels each layer once", async () => {
      expect(canvas.getAllByText("Compounds screened")).toHaveLength(1);
      expect(canvas.getAllByText("Hit rate")).toHaveLength(1);
    });
    await step("The chart fits its box", async () => {
      await expectChartFitsItsBox(canvasElement);
    });
  },
};

/** Readings as points with the curve fitted through them as a line. */
export const ScatterAndLine: Story = {
  args: {
    type: "scatter",
    title: "Dose response",
    dataSeries: [{ name: "Readings", x: dose, y: inhibition }],
    xTitle: "Dose step",
    yTitle: "Inhibition (%)",
    height: 360,
    layers: [{ type: "line", dataSeries: [{ name: "Fitted curve", x: fitDose, y: fitted }] }],
  } as Story["args"],
  parameters: {
    docs: {
      source: {
        language: "tsx",
        code: `<Chart
  type="scatter"
  title="Dose response"
  dataSeries={[{ name: "Readings", x: dose, y: inhibition }]}
  xTitle="Dose step"
  yTitle="Inhibition (%)"
  height={360}
  layers={[{ type: "line", dataSeries: [{ name: "Fitted curve", x: fitDose, y: fitted }] }]}
/>`,
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("The points and the curve render on one chart", async () => {
      await waitFor(() => {
        expect(canvas.getByText("Dose response")).toBeInTheDocument();
        expect(canvasElement.querySelector('[data-geom="points"]')).toBeInTheDocument();
      });
      expect(lines(canvasElement)).toHaveLength(1);
    });
    await step("The legend labels each layer once", async () => {
      expect(canvas.getAllByText("Readings")).toHaveLength(1);
      expect(canvas.getAllByText("Fitted curve")).toHaveLength(1);
    });
  },
};

/** A filled area with a line over it: the highest reading at each time point, and the mean. */
export const AreaAndLine: Story = {
  args: {
    type: "area",
    title: "Signal over time",
    dataSeries: [{ name: "Highest replicate", x: seconds, y: envelope }],
    xTitle: "Time (s)",
    yTitle: "Signal",
    height: 360,
    layers: [{ type: "line", variant: "lines+markers", dataSeries: [{ name: "Mean", x: seconds, y: mean }] }],
  } as Story["args"],
  parameters: {
    docs: {
      source: {
        language: "tsx",
        code: `<Chart
  type="area"
  title="Signal over time"
  dataSeries={[{ name: "Highest replicate", x: seconds, y: envelope }]}
  xTitle="Time (s)"
  yTitle="Signal"
  height={360}
  layers={[{ type: "line", variant: "lines+markers", dataSeries: [{ name: "Mean", x: seconds, y: mean }] }]}
/>`,
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("The area and the line render on one chart", async () => {
      await waitFor(() => {
        expect(canvas.getByText("Signal over time")).toBeInTheDocument();
        // The area's own outline and the mean.
        expect(lines(canvasElement)).toHaveLength(2);
      });
    });
    await step("The legend labels each layer once", async () => {
      expect(canvas.getAllByText("Highest replicate")).toHaveLength(1);
      expect(canvas.getAllByText("Mean")).toHaveLength(1);
    });
  },
};

/**
 * `layers` is a list, so a third layer is one more entry. Layers draw in order, on top of the
 * chart, and series colours continue through `CHART_COLORS` from one layer into the next.
 */
export const ThreeLayers: Story = {
  args: {
    type: "bar",
    title: "Hits, confirmed hits and trend",
    dataSeries: [{ name: "Hits", x: plates, y: hits }],
    xTitle: "Plate",
    yTitle: "Compounds",
    xTickText: plateNames,
    height: 360,
    layers: [
      { type: "line", dataSeries: [{ name: "Rolling mean (3 plates)", x: plates, y: rollingMean }] },
      { type: "scatter", dataSeries: [{ name: "Confirmed", x: plates, y: confirmed }] },
    ],
  } as Story["args"],
  parameters: {
    docs: {
      source: {
        language: "tsx",
        code: `<Chart
  type="bar"
  title="Hits, confirmed hits and trend"
  dataSeries={[{ name: "Hits", x: plates, y: hits }]}
  xTitle="Plate"
  yTitle="Compounds"
  xTickText={plateNames}
  height={360}
  layers={[
    { type: "line", dataSeries: [{ name: "Rolling mean (3 plates)", x: plates, y: rollingMean }] },
    { type: "scatter", dataSeries: [{ name: "Confirmed", x: plates, y: confirmed }] },
  ]}
/>`,
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step("All three layers render on one chart", async () => {
      await waitFor(() => {
        expect(canvas.getByText("Hits, confirmed hits and trend")).toBeInTheDocument();
        expect(bars(canvasElement)).toHaveLength(plates.length);
      });
      expect(lines(canvasElement)).toHaveLength(1);
      expect(canvasElement.querySelector('[data-geom="points"]')).toBeInTheDocument();
    });
    await step("The legend lists every series of every layer once", async () => {
      for (const name of ["Hits", "Rolling mean (3 plates)", "Confirmed"]) {
        expect(canvas.getAllByText(name)).toHaveLength(1);
      }
    });
  },
};

/**
 * What to do when a second axis would mislead: draw two charts that share an x axis, one measure
 * each. Nothing implies the two scales line up.
 */
export const TwoChartsInstead: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <Chart
        type="bar"
        title="Compounds screened"
        dataSeries={[{ name: "Compounds screened", x: plates, y: screened }]}
        yTitle="Compounds"
        xTickText={plateNames}
        height={220}
      />
      <Chart
        type="line"
        variant="lines+markers"
        title="Hit rate"
        dataSeries={[{ name: "Hit rate", x: plates, y: hitRate }]}
        xTitle="Plate"
        yTitle="Hit rate (%)"
        xTickText={plateNames}
        height={220}
      />
    </div>
  ),
  play: async ({ canvasElement, step }) => {
    await step("Two charts render, each with one y axis", async () => {
      await waitFor(() => {
        expect(canvasElement.querySelectorAll("svg[data-viz-panel]")).toHaveLength(2);
      });
      expect(rightAxis(canvasElement)).toBeNull();
    });
  },
};

const INTRO = `
One \`Chart\` can draw more than one layer. The chart you already have stays as it is: \`type\` and
\`dataSeries\` are its first layer, and the \`layers\` prop adds more on top. Each layer is the same
\`type\` + \`dataSeries\` pair.

- **Types that compose:** \`line\`, \`area\`, \`bar\` and \`scatter\`, as the chart or as a layer. The other
  types draw alone, and TypeScript rejects \`layers\` on them.
- **A layer takes** \`type\`, \`dataSeries\`, and optionally \`variant\` (that type's own) and \`axis\`
  (\`"y"\`, the default, or \`"y2"\`).
- **Stays on the chart:** \`title\`, \`xTitle\`, \`yTitle\`, \`y2Title\`, \`xRange\`, \`yRange\`, \`xTickText\`,
  \`width\` and \`height\`.
- **Shared:** the x axis, and one legend with one entry per series. Colours continue through
  \`CHART_COLORS\` across layers, and a series' own \`color\` still wins.
- **Needs** \`@tetrascience-npm/ts-lib-viz\` 0.3.0 or later. On an older version the chart draws without
  its layers and logs a console error.

In the examples, \`plates\`, \`hits\` and the other names are plain \`number[]\` arrays, and \`plateNames\` is
a \`string[]\` of tick labels.
`;

const SECOND_AXIS = `
## A second y axis

Layers read the left axis unless they say otherwise. A layer that states \`axis: "y2"\` reads a second
axis on the right, and \`y2Title\` names it. \`y2Title\` with no \`y2\` layer is ignored. There is one
right axis.
`;

const WHEN_NOT = `
## When not to use a second axis

The second axis is never the default, because two scales on one plot can mislead. Where the two
lines cross, and which one looks steeper, depends only on how the two axes happen to be scaled. A
reader takes both as findings.

Use \`axis: "y2"\` when the measures have different units and the reader needs them against the same
x positions, as with a count and the rate derived from it. Prefer one of these when you can:

- **Same unit, similar range:** keep every layer on the shared axis. This is the default.
- **Same unit, very different ranges:** normalise first, for example each series as a percentage of
  its own maximum or of a control, and plot the normalised values on one axis.
- **Different units, and the comparison matters more than the overlay:** draw two charts, one above
  the other, sharing the x axis.
`;

const BEYOND = `
## Where \`layers\` stops

\`layers\` covers overlaying line, area, bar and scatter series on a shared x axis, with at most one
extra y axis. For anything past that, such as facets, statistics (means, fits, smoothers),
annotations and reference lines, or log and time scales, build the chart with
[ts-lib-viz](https://www.npmjs.com/package/@tetrascience-npm/ts-lib-viz) itself. \`axis\` and \`y2\` are
ts-lib-viz's own names, so nothing needs relearning. The second-axis example above, built with ts-lib-viz
from one row per plate:
`;

const BUILDER_CODE = `import { plot } from "@tetrascience-npm/ts-lib-viz/core";
import { Viz } from "@tetrascience-npm/ts-lib-viz/react";

// One row per plate: { plate: "P01", screened: 352, hitRate: 3.4 }
<Viz
  {...plot(rows, { x: "plate" })
    .bar({ aes: { y: "screened" } })
    .line({ aes: { y: "hitRate" }, axis: "y2" })
    .point({ aes: { y: "hitRate" }, axis: "y2" })
    .labs({ headline: "Hit rate per plate", x: "Plate", y: "Compounds", y2: "Hit rate (%)" })
    .props()}
/>`;

/** The usage page: what composition can do, with the code for each example. */
function CompositionPage() {
  return (
    <>
      <Title>Chart composition</Title>
      <Markdown>{INTRO}</Markdown>
      <Markdown>{"## Bar and line on a shared axis"}</Markdown>
      <Canvas of={BarAndLine} sourceState="shown" />
      <Markdown>{SECOND_AXIS}</Markdown>
      <Canvas of={SecondAxis} sourceState="shown" />
      <Markdown>{"## Scatter and line\n\nReadings with a fitted or reference curve."}</Markdown>
      <Canvas of={ScatterAndLine} sourceState="shown" />
      <Markdown>
        {
          "## Area and line\n\nA filled area with a line over it. An area fills from zero, so a layer drawn before it is covered: put the area first."
        }
      </Markdown>
      <Canvas of={AreaAndLine} sourceState="shown" />
      <Markdown>
        {"## Three layers\n\n`layers` is a list, so a third layer needs no new API. Layers draw in order."}
      </Markdown>
      <Canvas of={ThreeLayers} sourceState="shown" />
      <Markdown>{WHEN_NOT}</Markdown>
      <Canvas of={TwoChartsInstead} sourceState="shown" />
      <Markdown>{BEYOND}</Markdown>
      <Source code={BUILDER_CODE} language="tsx" />
    </>
  );
}
