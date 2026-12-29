import { useMemo } from "react";

import type { ChartSpec } from "@tetrascience-npm/ts-lib-viz/core";

import { withViz, plot } from "@/components/charts/viz/viz-loader";
import { VizChart } from "@/components/charts/viz/VizChart";
import { CHART_COLORS } from "@/utils/colors";

/** Headroom above the tallest peak, so the base letters have room above the traces. */
const Y_HEADROOM_FACTOR = 1.2;
/** A base letter sits just above the tallest peak at its position, as a multiple of that peak. */
const LETTER_HEIGHT_FACTOR = 1.06;
/** Target number of y-axis ticks. */
const Y_TICK_TARGET = 4;
const LETTER_SIZE = 12;
const TRACE_WIDTH = 1.5;
/** Size used when the caller states neither a width nor a height, in pixels. */
const DEFAULT_WIDTH = 900;
const DEFAULT_HEIGHT = 600;

/** Tick spacing on the position axis when the caller states none, or states one that cannot be stepped by. */
const DEFAULT_POSITION_INTERVAL = 10;

/**
 * One colour per base, from the kit's categorical chart tokens (`--chart-1` … `--chart-4`),
 * so the traces follow the theme. The slots are the ones the Plotly chart used.
 */
const DEFAULT_BASE_COLORS = {
  A: CHART_COLORS[0],
  T: CHART_COLORS[2],
  G: CHART_COLORS[3],
  C: CHART_COLORS[1],
} as const;

interface PeakData {
  position: number;
  base?: string;
  peakA: number;
  peakT: number;
  peakG: number;
  peakC: number;
}

interface ElectropherogramProps {
  data?: PeakData[];
  width?: number;
  height?: number;
  positionInterval?: number;
  colorA?: string;
  colorT?: string;
  colorG?: string;
  colorC?: string;
  /** Headline over the chart. */
  headlineLabel?: string;
  /** Line under the headline. */
  subtitleLabel?: string;
  /** Title of the x-axis. */
  positionLabel?: string;
  /** Title of the y-axis. */
  signalIntensityLabel?: string;
}

/** The words the chart shows, each overridable through its `xxxLabel` prop. */
interface ElectropherogramLabels {
  headline: string;
  subtitle: string;
  position: string;
  signalIntensity: string;
}

const DEFAULT_LABELS: ElectropherogramLabels = {
  headline: "Called sequence",
  subtitle: "Each coloured trace is one base. The letter above a peak is the base called there.",
  position: "Position",
  signalIntensity: "Signal intensity",
};

const determineBase = (item: PeakData): string => {
  if (item.base !== undefined) return item.base;
  const peakValues = {
    A: item.peakA,
    T: item.peakT,
    G: item.peakG,
    C: item.peakC,
  };

  const values = Object.values(peakValues);
  const allEqual = values.every((val) => val === values[0]);

  if (allEqual) {
    return "";
  }

  let highestBase = "";
  let highestValue = 0;

  Object.entries(peakValues).forEach(([base, value]) => {
    if (value > highestValue) {
      highestBase = base;
      highestValue = value;
    }
  });

  return highestBase;
};

/** One row per position: the four trace heights, and the base letter in its own column. */
interface TraceRow {
  position: number;
  peakA: number;
  peakT: number;
  peakG: number;
  peakC: number;
  /** Height the called base's letter sits at: just above the tallest peak here. */
  callY: number;
  letterA: string;
  letterT: string;
  letterG: string;
  letterC: string;
}

type BaseColors = Record<"A" | "T" | "G" | "C", string>;

/** Evenly spaced y-axis ticks from zero to `max`, on a round step. */
function yAxisBreaks(max: number, targetCount: number = Y_TICK_TARGET): number[] {
  if (!(max > 0)) return [0];
  const rough = max / targetCount;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough) ?? magnitude * 10;
  const breaks: number[] = [];
  for (let value = 0; value <= max; value += step) breaks.push(value);
  return breaks;
}

/** Points drawn between two called positions, so each trace curves through every peak. */
const CURVE_SAMPLES = 8;
const HERMITE_SQUARE_LIMIT = 9;

type CurvePoint = { x: number; y: number };

/**
 * Tangent at each point for a monotone cubic (Fritsch–Carlson). A tangent is zero
 * where the trace turns, so the curve never overshoots a peak or dips below the
 * baseline between peaks. Expects at least two points.
 */
function monotoneTangents(xs: number[], slopes: number[]): number[] {
  const last = xs.length - 1;
  const tangents = xs.map((_, k) => {
    if (k === 0) return slopes[0];
    if (k === last) return slopes[last - 1];
    return slopes[k - 1] * slopes[k] <= 0 ? 0 : (slopes[k - 1] + slopes[k]) / 2;
  });
  for (let k = 0; k < last; k++) {
    const slope = slopes[k];
    if (slope === 0) {
      tangents[k] = 0;
      tangents[k + 1] = 0;
      continue;
    }
    const alpha = tangents[k] / slope;
    const beta = tangents[k + 1] / slope;
    const magnitude = alpha * alpha + beta * beta;
    if (magnitude > HERMITE_SQUARE_LIMIT) {
      const scale = 3 / Math.sqrt(magnitude);
      tangents[k] = scale * alpha * slope;
      tangents[k + 1] = scale * beta * slope;
    }
  }
  return tangents;
}

/** Cubic Hermite interpolation across one segment of width `width`, at fraction `t`. */
function hermite(y0: number, y1: number, m0: number, m1: number, width: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * width * m0 + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * width * m1;
}

/** Smallest and largest value, found in a loop: spreading a large array into Math.min/max throws. */
function extent(values: readonly number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

/**
 * The rows in ascending position, with rows that share a position merged into one that keeps the
 * tallest reading of each base. A curve needs strictly ascending x: two points at one x have no slope.
 */
function mergeByPosition(data: PeakData[]): PeakData[] {
  const merged: PeakData[] = [];
  for (const item of [...data].sort((a, b) => a.position - b.position)) {
    const previous = merged[merged.length - 1];
    if (previous?.position !== item.position) {
      merged.push({ ...item });
      continue;
    }
    previous.peakA = Math.max(previous.peakA, item.peakA);
    previous.peakT = Math.max(previous.peakT, item.peakT);
    previous.peakG = Math.max(previous.peakG, item.peakG);
    previous.peakC = Math.max(previous.peakC, item.peakC);
  }
  return merged;
}

/**
 * A smooth curve through every point, sampled densely enough to read as a curve.
 * `xs` must be strictly ascending. The curve passes through each peak exactly.
 */
function monotoneCurve(xs: number[], ys: number[]): CurvePoint[] {
  if (xs.length < 2) return xs.map((x, k) => ({ x, y: ys[k] }));
  const slopes = xs.slice(1).map((x, k) => (ys[k + 1] - ys[k]) / (x - xs[k]));
  const tangents = monotoneTangents(xs, slopes);
  const curve: CurvePoint[] = [];
  for (let k = 0; k < xs.length - 1; k++) {
    const width = xs[k + 1] - xs[k];
    for (let i = 0; i < CURVE_SAMPLES; i++) {
      const t = i / CURVE_SAMPLES;
      curve.push({ x: xs[k] + t * width, y: hermite(ys[k], ys[k + 1], tangents[k], tangents[k + 1], width, t) });
    }
  }
  const end = xs.length - 1;
  curve.push({ x: xs[end], y: ys[end] });
  return curve;
}

/** Builds the rows and spec ts-lib-viz draws the trace from. */
function buildElectropherogramSpec(
  data: PeakData[],
  positionInterval: number,
  colors: BaseColors,
  labels: ElectropherogramLabels,
): { rows: TraceRow[]; spec: ChartSpec } {
  // A loop, not a spread: Math.max over a large array of arguments throws.
  let maxValue = 0;
  for (const item of data) {
    for (const peak of [item.peakA, item.peakT, item.peakG, item.peakC]) {
      if (peak > maxValue) maxValue = peak;
    }
  }
  const yMax = maxValue * Y_HEADROOM_FACTOR;
  const positions = data.map((item) => item.position);
  const [minPosition, maxPosition] = extent(positions);

  // Pad by half a sample step on each side so the outermost peaks are not clipped (SW-2298).
  const step = positions.length > 1 ? (maxPosition - minPosition) / (positions.length - 1) : 1;

  const rows: TraceRow[] = data.map((item) => {
    const base = determineBase(item);
    const tallest = Math.max(item.peakA, item.peakT, item.peakG, item.peakC);
    return {
      position: item.position,
      peakA: item.peakA,
      peakT: item.peakT,
      peakG: item.peakG,
      peakC: item.peakC,
      callY: tallest * LETTER_HEIGHT_FACTOR,
      letterA: base === "A" ? "A" : "",
      letterT: base === "T" ? "T" : "",
      letterG: base === "G" ? "G" : "",
      letterC: base === "C" ? "C" : "",
    };
  });

  // A step that is zero, negative or not a number would never reach the last position.
  const interval =
    Number.isFinite(positionInterval) && positionInterval > 0 ? positionInterval : DEFAULT_POSITION_INTERVAL;
  const startPos = Math.ceil(minPosition / interval) * interval;
  const tickPositions: number[] = [];
  for (let pos = startPos; pos <= maxPosition; pos += interval) {
    tickPositions.push(pos);
  }

  const ordered = mergeByPosition(data);
  const xs = ordered.map((item) => item.position);
  const traceCurve = (pick: (item: PeakData) => number) => monotoneCurve(xs, ordered.map(pick));
  const curves = {
    A: traceCurve((item) => item.peakA),
    T: traceCurve((item) => item.peakT),
    G: traceCurve((item) => item.peakG),
    C: traceCurve((item) => item.peakC),
  };

  const letter = { fontSize: LETTER_SIZE, hjust: 0.5, vjust: 0 };
  const spec = plot(rows, { x: "position" })
    // Each trace is its own curve, and the subtitle explains them, so the field-named legend is hidden.
    .line({ data: curves.A, aes: { x: "x", y: "y" }, color: colors.A, linewidth: TRACE_WIDTH, showLegend: false })
    .line({ data: curves.T, aes: { x: "x", y: "y" }, color: colors.T, linewidth: TRACE_WIDTH, showLegend: false })
    .line({ data: curves.G, aes: { x: "x", y: "y" }, color: colors.G, linewidth: TRACE_WIDTH, showLegend: false })
    .line({ data: curves.C, aes: { x: "x", y: "y" }, color: colors.C, linewidth: TRACE_WIDTH, showLegend: false })
    .text({ aes: { y: "callY", label: "letterA" }, color: colors.A, showLegend: false, ...letter })
    .text({ aes: { y: "callY", label: "letterT" }, color: colors.T, showLegend: false, ...letter })
    .text({ aes: { y: "callY", label: "letterG" }, color: colors.G, showLegend: false, ...letter })
    .text({ aes: { y: "callY", label: "letterC" }, color: colors.C, showLegend: false, ...letter })
    .labs({ headline: labels.headline, subtitle: labels.subtitle })
    .scales({
      x: {
        title: labels.position,
        limits: [minPosition - step / 2, maxPosition + step / 2],
        breaks: tickPositions,
        grid: false,
      },
      y: { title: labels.signalIntensity, limits: [0, yMax], breaks: yAxisBreaks(maxValue), grid: false },
    })
    .spec();

  return { rows, spec };
}

/**
 * Electropherogram: four base traces, with the called base lettered
 * just above its peak and position numbers on the x-axis.
 *
 * ts-lib-viz draws the traces as straight segments; the Plotly spline is not
 * supported. `colorA`–`colorC` colour each trace and its letters. The Plotly
 * hover readout is replaced by ts-lib-viz's own.
 */
const ElectropherogramChart: React.FC<ElectropherogramProps> = ({
  data = [],
  width,
  height,
  positionInterval = DEFAULT_POSITION_INTERVAL,
  colorA = DEFAULT_BASE_COLORS.A,
  colorT = DEFAULT_BASE_COLORS.T,
  colorG = DEFAULT_BASE_COLORS.G,
  colorC = DEFAULT_BASE_COLORS.C,
  headlineLabel = DEFAULT_LABELS.headline,
  subtitleLabel = DEFAULT_LABELS.subtitle,
  positionLabel = DEFAULT_LABELS.position,
  signalIntensityLabel = DEFAULT_LABELS.signalIntensity,
}) => {
  const colors = useMemo<BaseColors>(
    () => ({ A: colorA, T: colorT, G: colorG, C: colorC }),
    [colorA, colorT, colorG, colorC],
  );
  const labels = useMemo<ElectropherogramLabels>(
    () => ({
      headline: headlineLabel,
      subtitle: subtitleLabel,
      position: positionLabel,
      signalIntensity: signalIntensityLabel,
    }),
    [headlineLabel, subtitleLabel, positionLabel, signalIntensityLabel],
  );
  const built = useMemo(
    () => (data.length === 0 ? null : buildElectropherogramSpec(data, positionInterval, colors, labels)),
    [data, positionInterval, colors, labels],
  );

  if (built === null) {
    return <div className="electropherogram-empty">No data available</div>;
  }

  return (
    <VizChart spec={built.spec} data={built.rows} width={width ?? DEFAULT_WIDTH} height={height ?? DEFAULT_HEIGHT} />
  );
};

const ElectropherogramChartLazy = withViz("ElectropherogramChart", ElectropherogramChart, "trace", {
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT,
});

export { ElectropherogramChartLazy as ElectropherogramChart };
export type { PeakData, ElectropherogramProps };
