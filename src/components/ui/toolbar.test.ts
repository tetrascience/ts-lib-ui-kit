import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { TOOLBAR_GLASS, TOOLBAR_ROW_HEIGHT, toolbarBodyPadding, toolbarBodyVars } from "./toolbar";

type Rgb = [number, number, number];

const css = readFileSync(path.resolve(process.cwd(), "src/index.tailwind.css"), "utf8");

/** A token's value in one theme's block, following `var()` to its oklch literal; the glass must track the real tokens. */
function token(theme: "light" | "dark", name: string): Rgb {
  // Each token is declared once for light, then once for dark.
  const declared = [...css.matchAll(new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "gmu"))].map((match) => match[1]);
  expect(declared, `--${name} is declared once per theme`).toHaveLength(2);
  const value = declared[theme === "light" ? 0 : 1];
  const reference = /^var\(--([\w-]+)\)$/u.exec(value);
  if (reference) return token(theme, reference[1]);
  const literal = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/u.exec(value);
  if (!literal) throw new Error(`--${name}: ${value} is not a plain oklch()`);
  return oklchToSrgb(Number(literal[1]), Number(literal[2]), Number(literal[3]));
}

/** CSS Color 4: oklch → oklab → linear sRGB → sRGB, clamped. */
function oklchToSrgb(lightness: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (channel: number) => {
    const c = Math.min(Math.max(channel, 0), 1);
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  return [
    encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** The browser composites the translucent fill over its backdrop in sRGB. */
const over = (fill: Rgb, alpha: number, backdrop: Rgb): Rgb =>
  fill.map((channel, i) => channel * alpha + backdrop[i] * (1 - alpha)) as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

describe.each(["light", "dark"] as const)("Floating toolbar contrast, %s", (theme) => {
  const alpha = Number(/(?:^|\s)bg-background\/(\d+)(?:\s|$)/u.exec(TOOLBAR_GLASS)?.[1]) / 100;
  const text = token(theme, "foreground");
  const card = token(theme, "card");

  it("keeps --foreground at 4.5:1 or better on the glass over the body", () => {
    expect(alpha).toBe(0.4);
    expect(contrast(text, over(token(theme, "background"), alpha, card))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps it over the densest backdrop, a traceback blurred to tone (45 % ink)", () => {
    const traceback = over(token(theme, "foreground"), 0.45, card);
    expect(contrast(text, over(token(theme, "background"), alpha, traceback))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps it on the opaque --card fallback", () => {
    expect(contrast(text, card)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("toolbarBodyPadding", () => {
  it.each([
    ["default", {}, 44, 44],
    ["compact", { size: "compact" }, 36, 36],
    ["with a second row", { rows: [TOOLBAR_ROW_HEIGHT.default] }, 80, 80],
    ["compact with a second row", { size: "compact", rows: [TOOLBAR_ROW_HEIGHT.compact] }, 68, 68],
    ["with a wider inset", { inset: 8 }, 52, 48],
    ["attached, in flow", { variant: "attached", rows: [36] }, 0, 0],
  ] as const)("%s", (_name, options, paddingTop, scrollPaddingTop) => {
    expect(toolbarBodyPadding(options)).toEqual({ paddingTop, scrollPaddingTop });
  });

  it("is available as custom properties", () => {
    expect(toolbarBodyVars({ size: "compact" })).toEqual({
      "--toolbar-body-pad": "36px",
      "--toolbar-scroll-pad": "36px",
    });
  });
});
