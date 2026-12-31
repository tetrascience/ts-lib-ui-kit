import { AreaPlotChart } from "./kinds/AreaPlot";
import { BarChartChart } from "./kinds/BarChart";
import { BoxPlotChart } from "./kinds/BoxPlot";
import { ChromatogramChart } from "./kinds/Chromatogram";
import { ComposedChartChart } from "./kinds/Composed";
import { ElectropherogramChart } from "./kinds/Electropherogram";
import { HistogramChart } from "./kinds/Histogram";
import { LinePlotChart } from "./kinds/LinePlot";
import { PieChartChart } from "./kinds/PieChart";
import { PlateMapChart } from "./kinds/PlateMap";
import { ScatterPlotChart } from "./kinds/ScatterPlot";
import { ScatterPlotInteractiveChart } from "./kinds/ScatterPlotInteractive";
import { StackedChromatogramChart } from "./kinds/StackedChromatogram";

import type { AreaPlotProps } from "./kinds/AreaPlot";
import type { BarChartProps } from "./kinds/BarChart";
import type { BoxPlotProps } from "./kinds/BoxPlot";
import type { ChromatogramProps } from "./kinds/Chromatogram";
import type { ChartComposition } from "./kinds/Composed";
import type { ElectropherogramProps } from "./kinds/Electropherogram";
import type { HistogramProps } from "./kinds/Histogram";
import type { LinePlotProps } from "./kinds/LinePlot";
import type { PieChartProps } from "./kinds/PieChart";
import type { PlateMapProps } from "./kinds/PlateMap";
import type { ScatterPlotProps } from "./kinds/ScatterPlot";
import type { ScatterPlotInteractiveProps } from "./kinds/ScatterPlotInteractive";
import type { StackedChromatogramProps } from "./kinds/StackedChromatogram";

/** A chart type that draws alone states no `layers`, so passing them is a type error. */
interface NotComposable {
  layers?: never;
  y2Title?: never;
}

/**
 * The chart to draw, and the props that chart takes. `type` picks the chart; every
 * other prop is the one that chart documents, so an editor completes them per type.
 *
 * A `line`, `area`, `bar` or `scatter` chart also takes `layers` and `y2Title`, which draw more
 * layers on the same chart. The other types draw alone.
 */
export type ChartProps =
  | ({ type: "line" } & LinePlotProps & ChartComposition)
  | ({ type: "area" } & AreaPlotProps & ChartComposition)
  | ({ type: "bar" } & BarChartProps & ChartComposition)
  | ({ type: "histogram" } & HistogramProps & NotComposable)
  | ({ type: "boxplot" } & BoxPlotProps & NotComposable)
  | ({ type: "scatter" } & ScatterPlotProps & ChartComposition)
  | ({ type: "scatterInteractive" } & ScatterPlotInteractiveProps & NotComposable)
  | ({ type: "pie" } & PieChartProps & NotComposable)
  | ({ type: "electropherogram" } & ElectropherogramProps & NotComposable)
  | ({ type: "chromatogram" } & ChromatogramProps & NotComposable)
  | ({ type: "stackedChromatogram" } & StackedChromatogramProps & NotComposable)
  | ({ type: "plateMap" } & PlateMapProps & NotComposable);

/** The `type` values `Chart` accepts. */
export type ChartType = ChartProps["type"];

/**
 * One component for every chart the kit draws.
 *
 * A `line`, `area`, `bar` or `scatter` chart can carry more layers of those four types on the same
 * plot through `layers`: counts as bars with a rate as a line, readings with a fitted curve, a band
 * with its mean. Layers share the x axis and one legend, and series colours continue through
 * `CHART_COLORS` from the chart into its layers. A layer reads the left y axis unless it states
 * `axis: "y2"`, which draws it against a second axis on the right titled by `y2Title`. The second
 * axis is opt-in because two scales on one plot can suggest a relationship the data does not have.
 *
 * `layers` needs `@tetrascience-npm/ts-lib-viz` 0.3.0 or later. For facets, statistics,
 * annotations or more axes, build the chart with ts-lib-viz itself.
 *
 * @example
 * <Chart type="histogram" dataSeries={[{ name: "Run 1", x: values }]} title="Peak heights" />
 * <Chart type="plateMap" data={wells} plateFormat="384" title="Screen" />
 * <Chart
 *   type="bar"
 *   dataSeries={[{ name: "Compounds screened", x: plates, y: counts }]}
 *   yTitle="Compounds"
 *   y2Title="Hit rate (%)"
 *   layers={[{ type: "line", dataSeries: [{ name: "Hit rate", x: plates, y: rate }], axis: "y2" }]}
 * />
 */
export function Chart(props: ChartProps) {
  // A chart with layers is one composed plot. Without them each type draws as it always has.
  if (props.layers?.length) {
    const Composed = ComposedChartChart[props.type];
    return <Composed {...props} />;
  }
  switch (props.type) {
    case "line":
      return <LinePlotChart {...props} />;
    case "area":
      return <AreaPlotChart {...props} />;
    case "bar":
      return <BarChartChart {...props} />;
    case "histogram":
      return <HistogramChart {...props} />;
    case "boxplot":
      return <BoxPlotChart {...props} />;
    case "scatter":
      return <ScatterPlotChart {...props} />;
    case "scatterInteractive":
      return <ScatterPlotInteractiveChart {...props} />;
    case "pie":
      return <PieChartChart {...props} />;
    case "electropherogram":
      return <ElectropherogramChart {...props} />;
    case "chromatogram":
      return <ChromatogramChart {...props} />;
    case "stackedChromatogram":
      return <StackedChromatogramChart {...props} />;
    case "plateMap":
      return <PlateMapChart {...props} />;
  }
}
