import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { compileAsApp } from "../audit-css-leaks";
import { buildTailwindSource, TAILWIND_SOURCE_BANNER } from "../build-tailwind-source";

const SOURCE = fs.readFileSync(path.resolve(__dirname, "../../../src/index.tailwind.css"), "utf8");

describe("buildTailwindSource", () => {
  let dist: string;
  let css: string;

  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "kit-tw-source-"));
    // Stands in for the kit's built JS.
    fs.writeFileSync(path.join(dist, "button.js"), 'export const c = "size-13 hover:bg-chart-7 not-a-utility";');
    css = await buildTailwindSource(SOURCE, dist);
    fs.writeFileSync(path.join(dist, "index.tailwind.css"), css);
  });
  afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));

  it("ships uncompiled Tailwind with nothing the app must install", () => {
    expect(css.startsWith(TAILWIND_SOURCE_BANNER)).toBe(true);
    expect(css).toContain("@theme inline {");
    expect(css).toContain("@utility ts-border-glow {");
    expect(css).toContain('@source inline("hover:bg-chart-7 size-13");');
    expect(css).not.toMatch(/^@import\s/m);
    expect(css).not.toContain("@fontsource");
    expect(css).toMatch(/url\("\.\/fonts\/[\w-]+\.woff2"\)/);
    expect(fs.readdirSync(path.join(dist, "fonts"))).toEqual(["inter-tight-latin-wght-normal.woff2"]);
    expect(css).toContain(".platemap-plot-wrapper");
  });

  it("registers the kit's tokens in an app's build and generates the kit's own classes (UXT-230)", async () => {
    const appMarkup = ["bg-muted/50", "bg-warning/10", "text-2xs", "data-open:block"];
    const out = await compileAsApp(path.join(dist, "index.tailwind.css"), appMarkup);

    for (const selector of [
      ".bg-muted\\/50",
      ".bg-warning\\/10",
      ".text-2xs",
      ".data-open\\:block",
      ".size-13",
      ".hover\\:bg-chart-7",
    ]) {
      expect(out, selector).toContain(`${selector} {`);
    }
  });
});
