import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { ChartSpec, Palettes, VizData } from "@tetrascience-npm/ts-lib-viz/core";
import type { VizProps } from "@tetrascience-npm/ts-lib-viz/react";

import { getLoadedViz, palettesFor } from "@/components/charts/viz/viz-loader";
import { useElementSize } from "@/hooks/use-element-size";

import "./viz-theme.css";

/**
 * Shared bridge from the chart props to ts-lib-viz.
 *
 * Each deprecated chart builds a `ChartSpec` and rows, then draws them here. The
 * wrapper owns the size: a stated width or height is fixed, and an omitted one
 * fills the parent, the same contract the Plotly charts had.
 */

/** A categorical map that paints series in the order given, cycling past the end. */
export function categoricalPalettes(colors: readonly string[]): Palettes {
  const base = palettesFor();
  return {
    ...base,
    categorical: (index) => colors[index % colors.length],
    categoricalSize: colors.length,
  };
}

export interface VizChartProps {
  spec: ChartSpec;
  data: VizData;
  palettes?: Palettes;
  width?: number;
  height?: number;
  /** Column naming each record, for the tooltip title and a click. */
  keyField?: string;
  /** Called with the geom a reader clicked, or null when a click clears it. */
  onSelect?: VizProps["onSelect"];
  /** The shape a reader drags out, when the chart selects by brush. */
  brush?: VizProps["brush"];
  /** Called with the records a brush covers, or null when the brush clears. */
  onBrush?: VizProps["onBrush"];
  /**
   * Called with the height the plot is drawn at once the headline and legend are taken off the
   * chart's own, and again when it changes. For a chart that sizes its marks from the plot.
   */
  onPlotHeight?: (plotHeight: number) => void;
}

/**
 * The Plotly charts ran a titled y-axis along its rule. ts-lib-viz defaults to a
 * horizontal caption above the ticks, so a y title that does not state its own
 * alignment is moved onto the rule to match.
 */
function alongTheRule(spec: ChartSpec): ChartSpec {
  const y = spec.scales?.y;
  if (!y?.title || y.titleAlign !== undefined) return spec;
  return { ...spec, scales: { ...spec.scales, y: { ...y, titleAlign: "center" } } };
}

/**
 * Matches the Plotly defaults the charts shipped with. Gridlines are on unless
 * the caller turns them off. An axis with no title gets an empty one, because
 * ts-lib-viz otherwise captions the axis with its field name ("x", "y", "series").
 */
function plotlyDefaults(spec: ChartSpec): ChartSpec {
  if (spec.scales === undefined) return spec;
  const axis = (scale: NonNullable<ChartSpec["scales"]>["x"]) => ({
    ...scale,
    title: scale?.title ?? "",
    grid: scale?.grid ?? true,
  });
  return { ...spec, scales: { ...spec.scales, x: axis(spec.scales.x), y: axis(spec.scales.y) } };
}

/** The gap Viz leaves either side of what it draws, in pixels. */
interface Bleed {
  left: number;
  right: number;
}
const NO_BLEED: Bleed = { left: 0, right: 0 };

/**
 * The least height the plot is drawn at, in pixels. A box shorter than its own headline and legend
 * would otherwise leave the plot nothing, and Viz reads a height of 0 as unset and draws at its
 * 320px default. Such a chart runs past its box instead, at a size that stays put.
 */
export const MIN_PLOT_HEIGHT = 48;

/** The plot's share of a chart `boxHeight` tall, once `extra` pixels of headline and legend come off. */
export function plotHeightIn(boxHeight: number, extra: number): number {
  return Math.max(Math.round(boxHeight) - extra, MIN_PLOT_HEIGHT);
}

/**
 * The element Viz measures for the plot's width, when the legend is stacked above or below it.
 * A legend beside the plot is left alone, since the plot then ends at the legend and not the edge.
 * `viz-theme.css` widens the same element.
 */
const PLOT_SELECTOR = "figure > .flex-col > .flex-1";

/**
 * How far each drawing inside `plot` stops short of the sides of its own SVG. Read against the SVG
 * and not the plot, because Viz redraws a resized plot a frame late and the two disagree until then.
 */
function bleedOf(plot: Element): Bleed {
  let left = Infinity;
  let right = Infinity;
  for (const drawing of plot.querySelectorAll("svg > g")) {
    const box = drawing.parentElement?.getBoundingClientRect();
    const drawn = drawing.getBoundingClientRect();
    if (!box || drawn.width === 0) continue;
    left = Math.min(left, drawn.left - box.left);
    right = Math.min(right, box.right - drawn.right);
  }
  if (left === Infinity) return NO_BLEED;
  // Whole pixels, so a sub-pixel change in the drawing does not redraw the chart.
  return { left: Math.max(Math.round(left), 0), right: Math.max(Math.round(right), 0) };
}

export function VizChart({
  spec,
  data,
  palettes,
  width,
  height,
  keyField,
  onSelect,
  brush,
  onBrush,
  onPlotHeight,
}: VizChartProps) {
  // Viz draws 320px tall unless the spec states a height, and it does not measure its parent. An
  // omitted height is therefore measured from the wrapper, so the chart fills the space it is given.
  const { Viz } = getLoadedViz().react;
  const [wrapperRef, measured] = useElementSize<HTMLDivElement>();

  // Filling only works when the parent has a height to give. In an auto-height parent `100%` is the
  // chart's own height, so feeding the measurement back to Viz would grow the chart without end.
  // While filling, the chart is out of flow and the wrapper measures the parent alone. When that
  // comes to nothing, the chart goes back in flow and Viz draws at its default height.
  const [parentHasHeight, setParentHasHeight] = useState(true);
  const [flowRef, flowSize] = useElementSize<HTMLDivElement>();
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const flow = flowRef.current;
    if (height !== undefined || !wrapper || !flow) {
      setParentHasHeight(true);
      return;
    }
    // Checked again on every resize, for a parent that opens after mount. The chart is taken out of
    // flow for the reading, so the answer does not depend on which way the chart is laid out now.
    const { position } = flow.style;
    flow.style.position = "absolute";
    const given = wrapper.clientHeight;
    flow.style.position = position;
    setParentHasHeight(given > 0);
  }, [height, wrapperRef, flowRef, measured, flowSize]);
  const fillsParent = height === undefined && parentHasHeight;

  // Viz reads the spec height as the plot's, and draws the headline and legend on top of it. The
  // chart's height, stated or filled, is the whole figure's, as it was with Plotly, so that extra
  // comes off the plot and the figure fits its box.
  const figureRef = useRef<HTMLDivElement>(null);
  const drawnHeight = useRef<number | undefined>(undefined);
  const [extra, setExtra] = useState(0);
  const boxHeight = height ?? (fillsParent && measured.height > 0 ? measured.height : undefined);
  const plotHeight = boxHeight === undefined ? undefined : plotHeightIn(boxHeight, extra);
  const onPlotHeightRef = useRef(onPlotHeight);
  onPlotHeightRef.current = onPlotHeight;
  useLayoutEffect(() => {
    if (plotHeight !== undefined) onPlotHeightRef.current?.(plotHeight);
  }, [plotHeight]);

  // Viz sizes the margins around the plot from an estimate of the tick labels, which leaves a gap
  // either side of what it draws. The gap is read off the drawing and handed to the stylesheet,
  // which widens the plot by it, so the axis starts flush with the headline and the legend.
  const [bleed, setBleed] = useState(NO_BLEED);

  // Read after every draw and again when the figure resizes on its own, as a wrapping legend does.
  // Each reading is paired with the height that draw used, so it never compares against a stale one.
  const observer = useRef<ResizeObserver | null>(null);
  const measure = useCallback(() => {
    const figure = figureRef.current;
    if (!figure) return;
    if (drawnHeight.current !== undefined) {
      setExtra(Math.max(Math.round(figure.offsetHeight) - drawnHeight.current, 0));
    }
    const plot = figure.querySelector(PLOT_SELECTOR);
    if (!plot) return;
    // Viz redraws the plot on its own when its width changes, and the gap can change with it.
    observer.current?.observe(plot);
    const next = bleedOf(plot);
    setBleed((previous) => (previous.left === next.left && previous.right === next.right ? previous : next));
  }, []);
  useLayoutEffect(() => {
    drawnHeight.current = plotHeight;
    measure();
  });
  useEffect(() => {
    const figure = figureRef.current;
    if (!figure || typeof ResizeObserver === "undefined") return;
    observer.current = new ResizeObserver(measure);
    observer.current.observe(figure);
    measure();
    // A web font that arrives after the first draw moves the labels without resizing anything.
    void document.fonts?.ready.then(() => observer.current && measure());
    return () => {
      observer.current?.disconnect();
      observer.current = null;
    };
  }, [measure]);

  const sized = useMemo<ChartSpec>(
    () => ({
      ...alongTheRule(plotlyDefaults(spec)),
      ...(width === undefined ? {} : { width }),
      ...(plotHeight === undefined ? {} : { height: plotHeight }),
    }),
    [spec, width, plotHeight],
  );

  return (
    <div
      ref={wrapperRef}
      data-ts-chart-box=""
      style={{ width: width ?? "100%", height: height ?? "100%" }}
      className="relative min-h-0 min-w-0"
    >
      <div ref={flowRef} className={fillsParent ? "absolute inset-0" : undefined}>
        <div
          ref={figureRef}
          data-ts-chart-plot=""
          style={
            {
              "--ts-chart-bleed-left": `${bleed.left}px`,
              "--ts-chart-bleed-right": `${bleed.right}px`,
            } as React.CSSProperties
          }
        >
          <Viz
            spec={sized}
            data={data}
            palettes={palettes}
            keyField={keyField}
            onSelect={onSelect}
            brush={brush}
            onBrush={onBrush}
          />
        </div>
      </div>
    </div>
  );
}
