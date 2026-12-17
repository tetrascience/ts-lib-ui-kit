import { expect, waitFor } from "storybook/test";

/**
 * Asserts that every chart in the story draws inside its own box.
 *
 * A chart's `height` is the whole figure's: headline, legend and plot. ts-lib-viz reads the spec
 * height as the plot's alone and draws the headline and legend on top, so `VizChart` takes them
 * back off. When it does not, the figure runs past its box and the legend lands under the next
 * element (1.2.0: LinePlot 60px over, Histogram, PlateMap and Chromatogram 32px). A check that only
 * finds the `<svg>` passes either way, so this one compares the figure against the box.
 *
 * The opposite failure passes a bottom-edge check too: a figure drawn far shorter than its box, as
 * when the headline comes off twice or the plot collapses to nothing. So the figure must also start
 * inside the box and fill it, and its plot must have a height.
 *
 * `VizChart` measures the headline and legend after the first draw and redraws, so the check
 * retries until the figure settles.
 */

/** Slack for sub-pixel rounding, in pixels. */
const ROUNDING = 0.5;
/** The least share of its box a figure fills. The plot is cut to whole pixels, so it is not always all of it. */
const FILLS_AT_LEAST = 0.95;

export async function expectChartFitsItsBox(canvasElement: HTMLElement): Promise<void> {
  await waitFor(
    () => {
      const boxes = [...canvasElement.querySelectorAll<HTMLElement>("[data-ts-chart-box]")];
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        const figure = box.querySelector<HTMLElement>("[data-ts-chart-plot]");
        const plot = figure?.querySelector("svg");
        expect(plot).toBeTruthy();
        expect(plot!.getBoundingClientRect().height).toBeGreaterThan(0);
        const drawn = figure!.getBoundingClientRect();
        const given = box.getBoundingClientRect();
        expect(drawn.top).toBeGreaterThanOrEqual(given.top - ROUNDING);
        expect(drawn.bottom).toBeLessThanOrEqual(given.bottom + ROUNDING);
        expect(drawn.height).toBeGreaterThanOrEqual(given.height * FILLS_AT_LEAST);
      }
    },
    { timeout: 15000 },
  );
}
