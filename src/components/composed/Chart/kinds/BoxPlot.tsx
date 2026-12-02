import { useMemo } from "react";

import { seriesPalettes, uniqueSeriesNames } from "./series";

import type { ChartSpec } from "@tetrascience-npm/ts-lib-viz/core";

import { plot, withViz } from "@/components/charts/viz/viz-loader";
import { VizChart } from "@/components/charts/viz/VizChart";

interface BoxDataSeries {
  y: number[];
  name: string;
  /** Optional color override (auto-assigned from CHART_COLORS if not provided) */
  color?: string;
  /**
   * Category per sample, aligned with `y`. A single entry labels the whole box and is applied to
   * every sample. Any other length is a data bug: the samples with no `x` are not drawn.
   */
  x?: string[] | number[];
  boxpoints?: "all" | "outliers" | "suspectedoutliers" | false;
  jitter?: number;
  pointpos?: number;
}

interface BoxPlotProps {
  dataSeries: BoxDataSeries[];
  /**
   * Fixed width in pixels. When omitted, the chart fills its container and
   * tracks the container's width via a `ResizeObserver`.
   */
  width?: number;
  /**
   * Fixed height in pixels. When omitted, the chart fills its container and
   * tracks the container's height via a `ResizeObserver`.
   */
  height?: number;
  xRange?: [number, number];
  yRange?: [number, number];
  xTitle?: string;
  yTitle?: string;
  title?: string;
  showPoints?: boolean;
}

/** One row per observation. `x` is the category the box is drawn under (the series name when none is given). */
export interface BoxRow {
  x: string;
  y: number;
  series: string;
}

/**
 * The category each sample of a series is drawn under. No `x` files every sample under the series
 * name, and a single `x` labels the whole box (SW-2298). Otherwise `x` is one category per sample;
 * a length that does not match `y` is a data bug, so it warns and the samples with no `x` are left
 * out instead of being drawn as a box of their own.
 */
function boxCategories(series: BoxDataSeries): Array<string | undefined> {
  const { x, y, name } = series;
  if (!x) return y.map(() => name);
  if (x.length === 1) return y.map(() => String(x[0]));
  if (x.length !== y.length) {
    console.warn(
      `[BoxPlot] Series "${name}" has ${x.length} x values for ${y.length} y values; ` +
        `only the first ${Math.min(x.length, y.length)} samples are drawn. ` +
        "Pass one x per sample, or a single x to label the whole box.",
    );
  }
  return y.map((_, index) => (index < x.length ? String(x[index]) : undefined));
}

/** Flattens the series into the rows ts-lib-viz draws. */
export function buildBoxRows(dataSeries: BoxDataSeries[]): BoxRow[] {
  const names = uniqueSeriesNames(dataSeries);
  return dataSeries.flatMap((series, seriesIndex) => {
    const categories = boxCategories(series);
    return series.y.flatMap((y, index) => {
      const x = categories[index];
      return x === undefined ? [] : [{ x, y, series: names[seriesIndex] }];
    });
  });
}

interface BoxSpecOptions {
  showPoints: boolean;
  title?: string;
  xTitle?: string;
  yTitle?: string;
  xRange?: [number, number];
  yRange?: [number, number];
}

/** Builds the ts-lib-viz spec. Points are drawn with jitter when `showPoints` is set. */
export function buildBoxSpec(rows: BoxRow[], options: BoxSpecOptions): ChartSpec {
  const { showPoints, title, xTitle, yTitle, xRange, yRange } = options;
  const builder = plot(rows, { x: "x", y: "y", color: "series", fill: "series" }).boxplot();
  const withPoints = showPoints ? builder.point({ position: "jitter" }) : builder;
  return withPoints
    .labs({ headline: title })
    .scales({
      x: { title: xTitle, limits: xRange },
      y: { title: yTitle, limits: yRange },
      // The legend names each series, so its field-name caption is blanked.
      color: { title: "" },
      fill: { title: "" },
    })
    .spec();
}

const BoxPlotChart: React.FC<BoxPlotProps> = ({
  dataSeries,
  width,
  height,
  xRange,
  yRange,
  xTitle,
  yTitle,
  title,
  showPoints = false,
}) => {
  const palettes = useMemo(
    () =>
      seriesPalettes(
        dataSeries,
        dataSeries.map((series) => series.y.length > 0),
      ),
    [dataSeries],
  );
  const rows = useMemo(() => buildBoxRows(dataSeries), [dataSeries]);
  const spec = useMemo<ChartSpec>(
    () => buildBoxSpec(rows, { showPoints, title, xTitle, yTitle, xRange, yRange }),
    [rows, showPoints, title, xTitle, yTitle, xRange, yRange],
  );

  return <VizChart spec={spec} data={rows} palettes={palettes} width={width} height={height} />;
};

const BoxPlotChartLazy = withViz("BoxPlotChart", BoxPlotChart, "box");

export { BoxPlotChartLazy as BoxPlotChart };
export type { BoxDataSeries, BoxPlotProps };
