/**
 * Emits `dist/index.tailwind.css`: the kit's Tailwind *source*, for apps that run
 * their own Tailwind 4 build (UXT-230). The app imports it after its own
 * `@import "tailwindcss"`, so the kit's `@theme` blocks register its tokens in the
 * app's build: `bg-primary`, `bg-muted/50`, `text-2xs` and the kit's custom
 * variants and `@utility` classes are generated on demand, and the app can
 * extend or override them with its own `@theme`.
 *
 * Built from `src/index.tailwind.css`, made self-contained:
 * - the `tailwindcss/theme` and `tailwindcss/utilities` imports are dropped
 *   (the app's `@import "tailwindcss"` provides them);
 * - `tw-animate-css` and `shadcn/tailwind.css` are inlined, so the app needs
 *   neither package;
 * - the brand font is copied next to the file and referenced relatively;
 * - the utility classes the kit's built JS uses are listed in `@source inline(…)`,
 *   so the app generates them without scanning the kit's package (which Yarn PnP
 *   keeps zipped, out of reach of Tailwind's scanner);
 * - the component `.scss` (compiled to CSS) is appended.
 *
 * `yarn tsx scripts/build/build-tailwind-source.ts [distDir]`
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { __unstable__loadDesignSystem as loadDesignSystem } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import * as sass from "sass";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(ROOT, "package.json"));

const SOURCE = path.join(ROOT, "src/index.tailwind.css");
const OUTPUT_FILE = "index.tailwind.css";
const FONT_DIR = "fonts";

/** The component stylesheets, which Vite bundles into index.css from the JS that imports them. */
export function componentScss(): string[] {
  return fs
    .readdirSync(path.join(ROOT, "src"), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".scss"))
    .map((file) => path.join("src", file))
    .sort();
}

const PROVIDED_BY_APP = [
  '@import "tailwindcss/theme" layer(theme);',
  '@import "tailwindcss/utilities" layer(utilities);',
];

export const TAILWIND_SOURCE_BANNER = `/* tetrascience-react-ui — Tailwind source entry (UXT-230).
 * For an app with its own Tailwind 4 build. Import it after Tailwind:
 *   @import "tailwindcss";
 *   @import "@tetrascience-npm/tetrascience-react-ui/index.tailwind.css";
 * Generated from src/index.tailwind.css by scripts/build/build-tailwind-source.ts; do not edit. */
`;

function replaceOnce(css: string, needle: string, replacement: string): string {
  if (!css.includes(needle)) throw new Error(`build-tailwind-source: expected \`${needle}\` in ${SOURCE}`);
  return css.replace(needle, () => replacement);
}

/** Stylesheets to inline, by their path inside the package: `tw-animate-css`
 *  exposes its own only under the `style` export condition, which Node cannot resolve. */
const INLINED: Record<string, string> = {
  "tw-animate-css": "dist/tw-animate.css",
  "shadcn/tailwind.css": "dist/tailwind.css",
};

function packageFile(specifier: string, file: string): string {
  const pkg = specifier.split("/")[0];
  const dir = (require.resolve.paths(pkg) ?? [])
    .map((nodeModules) => path.join(nodeModules, pkg))
    .find((candidate) => fs.existsSync(path.join(candidate, "package.json")));
  if (!dir) throw new Error(`build-tailwind-source: cannot find ${pkg}`);
  return path.join(dir, file);
}

/** The utility classes in the kit's built JS: what Tailwind extracts, kept only where it generates CSS. */
export async function kitCandidates(css: string, distDir: string): Promise<string[]> {
  const candidates = new Scanner({ sources: [{ base: distDir, pattern: "**/*.js", negated: false }] }).scan();
  const design = await loadDesignSystem(`@import "tailwindcss";\n${css}`, { base: ROOT });
  const generated = design.candidatesToCss(candidates);
  // `inline()` takes a quoted string and expands braces, so skip the rare candidate it would misread.
  return candidates.filter((candidate, i) => generated[i] && !/["{}]/.test(candidate)).sort();
}

export async function buildTailwindSource(source: string, distDir: string): Promise<string> {
  let css = source;

  for (const line of PROVIDED_BY_APP) css = replaceOnce(css, `${line}\n`, "");

  for (const [specifier, file] of Object.entries(INLINED)) {
    const inlined = fs.readFileSync(packageFile(specifier, file), "utf8");
    if (/@import\s/.test(inlined)) throw new Error(`build-tailwind-source: ${specifier} has its own @import`);
    css = replaceOnce(css, `@import "${specifier}";`, `/* ${specifier} (inlined) */\n${inlined.trim()}`);
  }

  // Bare-specifier url()s only resolve inside the kit's own build: ship the font and point at the copy.
  css = css.replace(/url\((@fontsource[^)]+)\)/g, (_match, specifier: string) => {
    const fileName = path.basename(specifier);
    fs.mkdirSync(path.join(distDir, FONT_DIR), { recursive: true });
    fs.copyFileSync(require.resolve(specifier), path.join(distDir, FONT_DIR, fileName));
    return `url("./${FONT_DIR}/${fileName}")`;
  });

  const components = componentScss()
    .map((file) => `/* ${file} */\n${sass.compile(path.join(ROOT, file)).css}`)
    .join("\n\n");

  const candidates = await kitCandidates(css, distDir);

  return `${TAILWIND_SOURCE_BANNER}${css.trimEnd()}

/* The utility classes the kit's components use, generated in the app's build. */
@source inline("${candidates.join(" ")}");

${components}
`;
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const distDir = path.resolve(process.argv[2] ?? "dist");
  const target = path.join(distDir, OUTPUT_FILE);
  fs.writeFileSync(target, await buildTailwindSource(fs.readFileSync(SOURCE, "utf8"), distDir));
  console.log(`wrote ${path.relative(process.cwd(), target)} (${fs.statSync(target).size} bytes)`);
}
