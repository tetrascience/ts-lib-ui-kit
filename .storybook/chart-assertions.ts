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
 * `VizChart` measures the headline and legend after the first draw and redraws, so the check
 * retries until the figure settles.
 */
export async function expectChartFitsItsBox(canvasElement: HTMLElement): Promise<void> {
  await waitFor(
    () => {
      const boxes = [...canvasElement.querySelectorAll<HTMLElement>("[data-ts-chart-box]")];
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        const figure = box.querySelector<HTMLElement>("[data-ts-chart-plot]");
        expect(figure?.querySelector("svg")).toBeTruthy();
        // Half a pixel of slack for sub-pixel rounding.
        expect(figure!.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().bottom + 0.5);
      }
    },
    { timeout: 15000 },
  );
}
