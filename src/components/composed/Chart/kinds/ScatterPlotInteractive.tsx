import { useMemo, useRef, useState } from "react";

import type {
  AxisConfig,
  MarkerShape,
  ScatterPlotInteractiveProps,
  ScatterPoint,
  SelectionMode,
} from "@/components/charts/ScatterPlotInteractive/types";
import type { Brushed, ChartSpec, Palettes, PointShape, Selected } from "@tetrascience-npm/ts-lib-viz/core";

import { colorRampFrom } from "@/components/charts/PlateMap/plate-spec";
import {
  DEFAULT_COLOR_SCALE,
  DEFAULT_MARKER_SIZE,
  DEFAULT_SIZE_RANGE,
} from "@/components/charts/ScatterPlotInteractive/constants";
import {
  applySelection,
  calculateRange,
  downsampleData,
  getSelectionMode,
} from "@/components/charts/ScatterPlotInteractive/utils";
import { palettesFor, plot, withViz } from "@/components/charts/viz/viz-loader";
import { categoricalPalettes, VizChart } from "@/components/charts/viz/VizChart";
import { CHART_COLORS } from "@/utils/colors";

/**
 * Drawn through ts-lib-viz. These props have no ts-lib-viz equivalent, so they are accepted and
 * ignored:
 *
 * - `tooltip.content` and `tooltip.enabled`: the tooltip always shows `tooltip.fields`.
 * - `showColorBar`: a continuous color always shows its legend.
 * - A named `colorMapping.colorScale` (a string): the kit's diverging ramp is used. A list of
 *   stops is drawn as given.
 * - `shapeMapping.categoryShapes`: ts-lib-viz picks the glyph for each category.
 * - A `categorical` `sizeMapping` (`categorySizes`): every point draws at the default size.
 * - `sizeMapping.min` and `sizeMapping.max`: a continuous size spans the data's own range.
 *
 * A box or lasso is one gesture, so when both are enabled the lasso wins.
 */

/** ts-lib-viz draws four glyphs. The other marker shapes fall back to a circle. */
const POINT_SHAPES: Partial<Record<MarkerShape, PointShape>> = {
  circle: "circle",
  square: "square",
  diamond: "diamond",
  "triangle-up": "triangle",
  "triangle-down": "triangle",
};

/** Columns the chart writes itself. A tooltip field with one of these names reads the chart column. */
const RESERVED_COLUMNS = new Set(["key", "x", "y", "label", "color", "shape", "size"]);

/** A metadata value as a table cell. Viz reads strings, numbers, booleans and null. */
const cell = (value: unknown): string | number | boolean | null => {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
};

/**
 * Plotly sized markers by diameter; ts-lib-viz sizes them by radius. Every size the caller
 * states is halved here, so a point keeps the diameter the Plotly chart drew it at.
 */
const toRadius = (diameter: number): number => diameter / 2;
const toRadiusRange = (range: readonly [number, number]): [number, number] => [toRadius(range[0]), toRadius(range[1])];

/** Radius added to a selected point, so it draws larger than the points around it. */
const SELECTED_GROWTH = 3;

/** The level a point's metadata value is filed under. A missing value is the empty level. */
const categoryOf = (point: ScatterPoint, field: string): string => String(point.metadata?.[field] ?? "");

/**
 * Categories in the order the rows first show them, which is the order ts-lib-viz numbers them in.
 * It reads the same level the rows write, so a missing, numeric or boolean value takes a slot of
 * its own and the colours after it stay on their categories.
 */
function firstSeenCategories(points: ScatterPoint[], field: string): string[] {
  const seen = new Set<string>();
  for (const point of points) seen.add(categoryOf(point, field));
  return [...seen];
}

const axisScale = (axis?: AxisConfig) => ({
  title: axis?.title,
  transform: axis?.scale === "log" ? ("log10" as const) : undefined,
  limits: axis?.range,
});

const ScatterPlotInteractiveChart: React.FC<ScatterPlotInteractiveProps> = ({
  data,
  title,
  xAxis,
  yAxis,
  colorMapping,
  shapeMapping,
  sizeMapping,
  tooltip,
  enableClickSelection = true,
  enableBoxSelection = true,
  enableLassoSelection = true,
  selectedIds: controlledSelectedIds,
  onSelectionChange,
  onPointClick,
  downsampling,
  width = 800,
  height = 600,
  className,
}) => {
  const modifiers = useRef({ shiftKey: false, ctrlKey: false, metaKey: false });
  const pointerEvent = useRef<MouseEvent | null>(null);
  // Without a `selectedIds` prop the chart keeps its own selection, as the Plotly chart did.
  const [internalSelectedIds, setInternalSelectedIds] = useState<Set<string | number>>(() => new Set());
  const isControlled = controlledSelectedIds !== undefined;
  const selectedIds = isControlled ? controlledSelectedIds : internalSelectedIds;

  const sampled = useMemo(
    () => (downsampling?.enabled ? downsampleData(data, downsampling) : data),
    [data, downsampling],
  );

  const categories = useMemo(
    () =>
      colorMapping?.type === "categorical" && colorMapping.field
        ? firstSeenCategories(sampled, colorMapping.field)
        : [],
    [sampled, colorMapping],
  );
  const categoryColors = useMemo(
    () =>
      categories.map(
        (category, index) => colorMapping?.categoryColors?.[category] ?? CHART_COLORS[index % CHART_COLORS.length],
      ),
    [categories, colorMapping],
  );
  // A continuous color runs along the kit's diverging ramp, or the stops the caller states.
  const colorScale = colorMapping?.type === "continuous" ? colorMapping.colorScale : undefined;
  const palettes: Palettes | undefined = useMemo(() => {
    if (colorMapping?.type === "continuous") {
      const stops = Array.isArray(colorScale) ? colorScale : DEFAULT_COLOR_SCALE;
      return { ...palettesFor(), sequential: colorRampFrom(stops) };
    }
    return categoryColors.length > 0 ? categoricalPalettes(categoryColors) : undefined;
  }, [categoryColors, colorMapping?.type, colorScale]);

  const colorField = colorMapping?.field;
  const colorIsContinuous = colorMapping?.type === "continuous";
  // Not reached for a static color: its one value is the layer's constant.
  const shapeField = shapeMapping?.type === "categorical" ? shapeMapping.field : undefined;
  const sizeField = sizeMapping?.type === "continuous" ? sizeMapping.field : undefined;

  const tooltipFields = useMemo(() => tooltip?.fields ?? ["label"], [tooltip?.fields]);
  const rows = useMemo(
    () =>
      sampled.map((point: ScatterPoint) => ({
        key: String(point.id),
        x: point.x,
        y: point.y,
        label: point.label ?? String(point.id),
        color: colorField
          ? colorIsContinuous
            ? Number(point.metadata?.[colorField])
            : categoryOf(point, colorField)
          : null,
        shape: shapeField ? String(point.metadata?.[shapeField] ?? "") : null,
        size: sizeField ? Number(point.metadata?.[sizeField]) : null,
        ...Object.fromEntries(
          tooltipFields
            .filter((field) => !RESERVED_COLUMNS.has(field))
            .map((field) => [field, cell(point.metadata?.[field])]),
        ),
      })),
    [sampled, colorField, colorIsContinuous, shapeField, sizeField, tooltipFields],
  );

  const selectedRows = useMemo(() => {
    if (!selectedIds || selectedIds.size === 0) return [];
    const keys = new Set([...selectedIds].map(String));
    return rows.filter((row) => keys.has(row.key));
  }, [rows, selectedIds]);

  const spec = useMemo<ChartSpec>(() => {
    const base = colorMapping?.type === "static" ? (colorMapping.value ?? CHART_COLORS[0]) : undefined;
    const shape = shapeMapping?.type === "static" ? POINT_SHAPES[shapeMapping.value ?? "circle"] : undefined;
    const size = sizeMapping?.type === "static" ? toRadius(sizeMapping.value ?? DEFAULT_MARKER_SIZE) : undefined;
    const aes = {
      x: "x",
      y: "y",
      ...(colorField ? { color: "color" } : {}),
      ...(shapeField ? { shape: "shape" } : {}),
      ...(sizeField ? { size: "size" } : {}),
    };
    const sizeRange = toRadiusRange(sizeMapping?.sizeRange ?? DEFAULT_SIZE_RANGE);
    const selectedSize = (size ?? toRadius(DEFAULT_MARKER_SIZE)) + SELECTED_GROWTH;
    let builder = plot(rows, aes);
    if (selectedRows.length > 0) {
      builder = builder.point({
        data: selectedRows,
        size: selectedSize,
        color: base,
        shape,
        ...(sizeField ? { sizeRange: [sizeRange[0] + SELECTED_GROWTH, sizeRange[1] + SELECTED_GROWTH] } : {}),
      });
    }
    builder = builder.point({ color: base, shape, size, ...(sizeField ? { sizeRange } : {}) });
    return builder
      .tooltip(tooltip?.fields ?? ["label"])
      .labs({ headline: title })
      .scales({
        x: axisScale(xAxis),
        y: axisScale(yAxis),
        ...(colorIsContinuous && colorField
          ? {
              color: {
                title: colorField,
                limits: [
                  colorMapping?.min ?? calculateRange(sampled, colorField).min,
                  colorMapping?.max ?? calculateRange(sampled, colorField).max,
                ],
              },
            }
          : {}),
      })
      .spec();
  }, [
    rows,
    selectedRows,
    colorMapping,
    shapeMapping,
    sizeMapping,
    colorField,
    colorIsContinuous,
    shapeField,
    sizeField,
    tooltip,
    title,
    xAxis,
    yAxis,
    sampled,
  ]);

  const brush = enableLassoSelection ? "lasso" : enableBoxSelection ? "box" : undefined;
  const anySelection = enableClickSelection || enableBoxSelection || enableLassoSelection;

  // Viz reports records by their string key. Map them back to the caller's ids
  // so a numeric id stays a number in onSelectionChange.
  const idByKey = useMemo(() => new Map(sampled.map((point) => [String(point.id), point.id])), [sampled]);

  const emit = (keys: string[], mode: SelectionMode) => {
    const ids = keys.map((key) => idByKey.get(key) ?? key);
    const next = applySelection(selectedIds ?? new Set(), new Set(ids), mode);
    if (!isControlled) setInternalSelectedIds(next);
    onSelectionChange?.(next, mode);
  };

  const onSelect = (hit: Selected | null) => {
    // A click on empty plot area clears the selection, whichever gesture made it.
    if (!hit) {
      if (anySelection) emit([], "replace");
      return;
    }
    if (!enableClickSelection) return;
    const mode = getSelectionMode(modifiers.current);
    emit(hit.keys, mode);
    const point = sampled.find((candidate) => String(candidate.id) === hit.keys[0]);
    if (point && onPointClick && pointerEvent.current) onPointClick(point, pointerEvent.current);
  };

  // A brush that clears on a mode change is not a deselect; a click on empty area is, and reaches onSelect.
  const onBrush = (brushed: Brushed | null) => {
    if (!brushed) return;
    emit(brushed.keys, getSelectionMode(modifiers.current));
  };

  return (
    <div
      className={className}
      onPointerDownCapture={(event) => {
        modifiers.current = event;
        pointerEvent.current = event.nativeEvent;
      }}
    >
      <VizChart
        spec={spec}
        data={rows}
        keyField="key"
        palettes={palettes}
        width={width}
        height={height}
        brush={brush}
        onBrush={onBrush}
        onSelect={onSelect}
      />
    </div>
  );
};

const ScatterPlotInteractiveChartLazy = withViz("ScatterPlotInteractiveChart", ScatterPlotInteractiveChart, "scatter", {
  width: 800,
  height: 600,
});

export { ScatterPlotInteractiveChartLazy as ScatterPlotInteractiveChart };
export type { ScatterPlotInteractiveProps };
