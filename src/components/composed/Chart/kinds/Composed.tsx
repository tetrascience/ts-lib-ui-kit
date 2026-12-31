import { useEffect, useMemo } from "react";

import { AreaPlotChart, areaRows } from "./AreaPlot";
import { BarChartChart, buildBarRows } from "./BarChart";
import { LinePlotChart, lineRows } from "./LinePlot";
import { ScatterPlotChart } from "./ScatterPlot";
import { uniqueSeriesNames } from "./series";

import type { AreaDataSeries, AreaPlotProps, AreaPlotVariant } from "./AreaPlot";
import type { BarChartProps, BarChartVariant, BarDataSeries } from "./BarChart";
import type { LineDataSeries, LinePlotProps, LinePlotVariant } from "./LinePlot";
import type { ScatterPlotDataSeries, ScatterPlotProps, ScatterPlotVariant } from "./ScatterPlot";
import type { ChartSpec } from "@tetrascience-npm/ts-lib-viz/core";

import { plot, vizDrawsLayers, withViz } from "@/components/charts/viz/viz-loader";
import { VizChart } from "@/components/charts/viz/VizChart";
import { seriesColor } from "@/utils/colors";

/**
 * Which vertical axis a layer reads: `"y"`, the left axis every chart has, or `"y2"`, a second
 * axis on the right with its own scale. The names are ts-lib-viz's.
 */
export type ChartLayerAxis = "y" | "y2";

interface LayerPlacement {
  /**
   * The vertical axis this layer reads. `"y"` (the default) shares the chart's left axis. `"y2"`
   * draws against a second axis on the right, titled by the chart's `y2Title`.
   */
  axis?: ChartLayerAxis;
}

/**
 * One more layer on a `Chart`: the same `type` and `dataSeries` pair the chart itself takes, with
 * that type's `variant`. Layers share the chart's x axis.
 */
export type ChartLayer =
  | ({ type: "line"; dataSeries: LineDataSeries[]; variant?: LinePlotVariant } & LayerPlacement)
  | ({ type: "area"; dataSeries: AreaDataSeries[]; variant?: AreaPlotVariant } & LayerPlacement)
  | ({ type: "bar"; dataSeries: BarDataSeries[]; variant?: BarChartVariant } & LayerPlacement)
  | ({
      type: "scatter";
      dataSeries: ScatterPlotDataSeries | ScatterPlotDataSeries[];
      variant?: ScatterPlotVariant;
    } & LayerPlacement);

/** The `type` values that take `layers`, as the chart or as a layer. */
export type ComposableChartType = ChartLayer["type"];

/** The props that compose more layers onto a `line`, `area`, `bar` or `scatter` chart. */
export interface ChartComposition {
  /**
   * More layers, drawn in order on top of the chart. Each is a `type` and `dataSeries` pair, as
   * the chart itself takes, and shares the chart's x axis. A layer reads the left axis unless it
   * states `axis: "y2"`. The legend lists every series of every layer once, and series colours
   * continue through `CHART_COLORS` from the chart into its layers.
   *
   * Needs `@tetrascience-npm/ts-lib-viz` 0.3.0 or later. On an older version the chart draws
   * without its layers and logs a console error.
   */
  layers?: ChartLayer[];
  /** Title of the second y axis, on the right. Ignored unless a layer states `axis: "y2"`. */
  y2Title?: string;
}

/** The chart's own layer and the chart-level props, for each type that composes. */
export type ComposedChartProps = ChartComposition &
  (
    | ({ type: "line" } & LinePlotProps)
    | ({ type: "area" } & AreaPlotProps)
    | ({ type: "bar" } & BarChartProps)
    | ({ type: "scatter" } & ScatterPlotProps)
  );

type Row = Record<string, string | number>;

/** A layer as the spec builder reads it: its kind, its rows, and the colour of each series it draws. */
export interface ComposedLayer {
  type: ComposableChartType;
  variant?: string;
  axis: ChartLayerAxis;
  rows: Row[];
  hasErrorBars: boolean;
  /** Scatter only: the marker diameter in pixels. */
  markerSize?: number;
}

interface NamedSeries {
  name: string;
  color?: string;
  x: number[];
}

const seriesOf = (layer: Pick<ChartLayer, "dataSeries">): NamedSeries[] =>
  Array.isArray(layer.dataSeries) ? layer.dataSeries : [layer.dataSeries];

function layerRows(layer: ChartLayer, names: string[]): Row[] {
  switch (layer.type) {
    case "line":
      return lineRows(layer.dataSeries.map((series, index) => ({ ...series, name: names[index] }))).map((row) => ({
        ...row,
      }));
    case "area":
      return areaRows(
        layer.dataSeries.map((series, index) => ({ ...series, name: names[index] })),
        layer.variant ?? "normal",
      ).map((row) => ({ ...row }));
    case "bar":
      return buildBarRows(layer.dataSeries.map((series, index) => ({ ...series, name: names[index] }))).map((row) => ({
        ...row,
      }));
    case "scatter":
      return seriesOf(layer).flatMap((series, seriesIndex) =>
        series.x.map((x, index) => ({
          x,
          y: (series as ScatterPlotDataSeries).y[index],
          series: names[seriesIndex],
        })),
      );
  }
}

const drawsErrorBars = (layer: ChartLayer): boolean => {
  if (layer.type === "bar") return layer.dataSeries.some((series) => series.error_y?.visible);
  return layer.type === "line" && layer.variant === "lines+markers+error_bars";
};

/** What `composeLayers` hands the spec builder. */
export interface Composition {
  layers: ComposedLayer[];
  /** Every row of every layer, for the chart's own table. */
  rows: Row[];
  /** The colour each series draws in, keyed by the name the legend shows. */
  colors: Record<string, string>;
}

/**
 * Flattens the chart's own layer and its `layers` into rows. Series are named and coloured across
 * all layers at once: a name repeated in another layer is counted ("Hits", then "Hits (2)") so the
 * legend lists each series once, and colours continue through `CHART_COLORS` from one layer into
 * the next. A series' own `color` wins.
 */
export function composeLayers(layers: readonly (ChartLayer & { markerSize?: number })[]): Composition {
  const every = layers.flatMap(seriesOf);
  const names = uniqueSeriesNames(every);
  const colors: Record<string, string> = {};
  every.forEach((series, index) => {
    colors[names[index]] = seriesColor(index, series.color);
  });
  let taken = 0;
  const composed = layers.map((layer): ComposedLayer => {
    const count = seriesOf(layer).length;
    const rows = layerRows(layer, names.slice(taken, taken + count));
    taken += count;
    return {
      type: layer.type,
      variant: layer.variant,
      axis: layer.axis ?? "y",
      rows,
      hasErrorBars: drawsErrorBars(layer),
      markerSize: layer.markerSize,
    };
  });
  return { layers: composed, rows: composed.flatMap((layer) => layer.rows), colors };
}

interface ComposedSpecOptions {
  title?: string;
  xTitle?: string;
  yTitle?: string;
  y2Title?: string;
  xRange?: [number, number];
  yRange?: [number, number];
  xTickText?: string[];
}

const BAR_POSITION = { group: "dodge", stack: "stack", overlay: "identity" } as const;

/** The marker diameter a scatter draws at when the chart states none, in pixels. */
const DEFAULT_MARKER_SIZE = 10;

/** The plot every layer is added to: all rows, x shared, and each series its own colour. */
const startPlot = (rows: Row[]) => plot(rows, { x: "x", color: "series" });
type Builder = ReturnType<typeof startPlot>;

/** Adds one layer's geoms. Every geom reads the layer's own rows and, where asked, the second scale. */
function addLayer(builder: Builder, layer: ComposedLayer): Builder {
  // `axis` is stated only for the second scale, so a shared-axis layer's spec is the plain one.
  const own = { data: layer.rows, ...(layer.axis === "y2" ? { axis: "y2" as const } : {}) };
  const withErrorBars = (drawn: Builder) =>
    layer.hasErrorBars ? drawn.errorbar({ ...own, aes: { ymin: "lo", ymax: "hi" }, showLegend: false }) : drawn;
  switch (layer.type) {
    case "bar":
      return withErrorBars(
        builder.bar({
          ...own,
          aes: { y: "y", fill: "series" },
          position: BAR_POSITION[(layer.variant as BarChartVariant | undefined) ?? "group"],
        }),
      );
    case "area":
      // A ribbon from its baseline to its top with its outline, as the area chart draws it.
      return builder
        .ribbon({ ...own, aes: { ymin: "lo", ymax: "hi", fill: "series" }, alpha: 1 })
        .line({ ...own, aes: { y: "hi" }, showLegend: false });
    case "line": {
      const line = builder.line({ ...own, aes: { y: "y" } });
      const markers = layer.variant === "lines+markers" || layer.variant === "lines+markers+error_bars";
      return withErrorBars(markers ? line.point({ ...own, aes: { y: "y" }, showLegend: false }) : line);
    }
    case "scatter":
      return builder.point({
        ...own,
        aes: layer.variant === "stacked" ? { y: "y", shape: "series" } : { y: "y" },
        size: (layer.markerSize ?? DEFAULT_MARKER_SIZE) / 2,
      });
  }
}

/**
 * Builds the ts-lib-viz spec for a composed chart: each layer's geoms in order, every layer reading
 * its own rows, and the layers that ask for it reading the second vertical scale.
 */
export function buildComposedSpec(composition: Composition, options: ComposedSpecOptions): ChartSpec {
  const { title, xTitle, yTitle, y2Title, xRange, yRange, xTickText } = options;
  const { layers, rows, colors } = composition;
  const xTicks = [...new Set(rows.map((row) => row.x as number))].sort((a, b) => a - b);
  const usesY2 = layers.some((layer) => layer.axis === "y2");
  const builder = layers.reduce(addLayer, startPlot(rows));

  return builder
    .labs({ headline: title })
    .scales({
      x: {
        title: xTitle,
        limits: xRange,
        ...(xTickText?.length === xTicks.length
          ? {
              breaks: xTicks,
              labels: Object.fromEntries(xTicks.map((tick, index) => [String(tick), xTickText[index] ?? String(tick)])),
            }
          : {}),
      },
      y: { title: yTitle, limits: yRange },
      ...(usesY2 ? { y2: { title: y2Title ?? "" } } : {}),
      // The legend names each series, so its field-name caption is blanked. Each series is given its
      // colour by name, so the order the layers' rows arrive in cannot move a colour.
      color: { title: "", values: colors },
      fill: { title: "", values: colors },
    })
    .spec();
}

const OLD_VIZ_MESSAGE =
  "Chart: `layers` needs @tetrascience-npm/ts-lib-viz 0.3.0 or later. The installed version is older, " +
  "so the chart is drawn without its layers. Upgrade it (e.g. `yarn add @tetrascience-npm/ts-lib-viz@^0.3.0`).";

const ComposedPlot: React.FC<ComposedChartProps> = (props) => {
  const { type, dataSeries, variant, layers, title, xTitle, yTitle, y2Title, xRange, yRange, width, height } = props;
  const xTickText = "xTickText" in props ? props.xTickText : undefined;
  const markerSize = "markerSize" in props ? props.markerSize : undefined;

  const composition = useMemo(() => {
    const base = { type, dataSeries, variant, markerSize } as ChartLayer & { markerSize?: number };
    return composeLayers([base, ...(layers ?? [])]);
  }, [type, dataSeries, variant, markerSize, layers]);
  const spec = useMemo<ChartSpec>(
    () => buildComposedSpec(composition, { title, xTitle, yTitle, y2Title, xRange, yRange, xTickText }),
    [composition, title, xTitle, yTitle, y2Title, xRange, yRange, xTickText],
  );

  return <VizChart spec={spec} data={composition.rows} width={width} height={height} />;
};

/** The chart alone, as its type draws it without layers. */
function PlainChart(props: ComposedChartProps) {
  switch (props.type) {
    case "line":
      return <LinePlotChart {...props} />;
    case "area":
      return <AreaPlotChart {...props} />;
    case "bar":
      return <BarChartChart {...props} />;
    case "scatter":
      return <ScatterPlotChart {...props} />;
  }
}

const ComposedChart: React.FC<ComposedChartProps> = (props) => {
  // The peer range still admits ts-lib-viz releases that cannot draw layers. There the chart draws
  // alone, exactly as it does without `layers`, and says why.
  const supported = vizDrawsLayers();
  useEffect(() => {
    if (!supported) console.error(OLD_VIZ_MESSAGE);
  }, [supported]);
  return supported ? <ComposedPlot {...props} /> : <PlainChart {...props} />;
};

/** One lazy chart per base type, so the placeholder drawn while ts-lib-viz loads has the chart's own outline. */
export const ComposedChartChart = {
  line: withViz("ComposedLineChart", ComposedChart, "line"),
  area: withViz("ComposedAreaChart", ComposedChart, "area"),
  bar: withViz("ComposedBarChart", ComposedChart, "bar"),
  scatter: withViz("ComposedScatterChart", ComposedChart, "scatter"),
} satisfies Record<ComposableChartType, React.FC<ComposedChartProps>>;
