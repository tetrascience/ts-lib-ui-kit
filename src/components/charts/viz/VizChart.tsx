import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { ChartAnnotationProps } from "@/components/composed/Chart/annotations";
import type { ChartSpec, Palettes, VizData } from "@tetrascience-npm/ts-lib-viz/core";
import type { VizProps } from "@tetrascience-npm/ts-lib-viz/react";

import { getLoadedViz, palettesFor } from "@/components/charts/viz/viz-loader";
import { withAnnotations } from "@/components/composed/Chart/annotations";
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

export interface VizChartProps extends ChartAnnotationProps {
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
  referenceLines,
  annotations,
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
  useLayoutEffect(() => {
    // A stated height resets the answer, so the next omitted one is measured out of flow again.
    setParentHasHeight(height !== undefined || (wrapperRef.current?.clientHeight ?? 0) > 0);
  }, [height, wrapperRef]);
  const fillsParent = height === undefined && parentHasHeight;

  // Viz reads the spec height as the plot's, and draws the headline and legend on top of it. A
  // chart that fills its parent takes that extra off, so the whole figure fits the space.
  const figureRef = useRef<HTMLDivElement>(null);
  const drawnHeight = useRef<number | undefined>(undefined);
  const [extra, setExtra] = useState(0);
  const filledHeight = fillsParent && measured.height > 0 ? Math.max(measured.height - extra, 0) : undefined;
  // Read after every draw and again when the figure resizes on its own, as a wrapping legend does.
  // Each reading is paired with the height that draw used, so it never compares against a stale one.
  const measureExtra = useCallback(() => {
    const figure = figureRef.current;
    if (!figure || drawnHeight.current === undefined) return;
    setExtra(Math.max(Math.round(figure.offsetHeight) - drawnHeight.current, 0));
  }, []);
  useLayoutEffect(() => {
    drawnHeight.current = filledHeight;
    measureExtra();
  });
  useEffect(() => {
    const figure = figureRef.current;
    if (!figure || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureExtra);
    observer.observe(figure);
    return () => observer.disconnect();
  }, [measureExtra]);

  const resolvedHeight = height ?? filledHeight;

  const sized = useMemo<ChartSpec>(
    () => ({
      ...withAnnotations(alongTheRule(plotlyDefaults(spec)), referenceLines, annotations),
      ...(width === undefined ? {} : { width }),
      ...(resolvedHeight === undefined ? {} : { height: resolvedHeight }),
    }),
    [spec, width, resolvedHeight, referenceLines, annotations],
  );

  return (
    <div
      ref={wrapperRef}
      style={{ width: width ?? "100%", height: height ?? (parentHasHeight ? "100%" : undefined) }}
      className="relative min-h-0 min-w-0"
    >
      <div className={fillsParent ? "absolute inset-0" : undefined}>
        <div ref={figureRef}>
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
