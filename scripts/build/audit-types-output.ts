/**
 * Fails the build when the emitted declarations do not match package.json's
 * `exports` map (UXT-105). Rollup writes the runtime files wherever the entry
 * keys say, but vite-plugin-dts infers its own output root, so a change to what
 * it compiles can move every `.d.ts` without any other check noticing: the
 * package then publishes with no usable types.
 *
 * Run as part of `yarn build`: `yarn tsx scripts/build/audit-types-output.ts [packageDir]`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Declarations for stories and tests are never part of the published API. */
const NON_API_DECLARATION = /(\.(stories|test)\.d\.ts$)|(\/__tests__\/)/;

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

/** Every `types` path in an exports entry, including ones nested under import/require. */
function typesTargets(entry: unknown): string[] {
  if (typeof entry !== "object" || entry === null) return [];
  return Object.entries(entry).flatMap(([condition, value]) =>
    condition === "types" && typeof value === "string" ? [value] : typesTargets(value),
  );
}

function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(`^${escaped.replaceAll("*", "[^/]+")}$`);
}

export function auditTypesOutput(packageDir: string): string[] {
  const manifest: { exports?: Record<string, unknown> } = JSON.parse(
    fs.readFileSync(path.join(packageDir, "package.json"), "utf8"),
  );
  const emitted = listFiles(path.join(packageDir, "dist")).map(
    (file) => `./${path.relative(packageDir, file).split(path.sep).join("/")}`,
  );
  const problems: string[] = [];

  for (const [subpath, entry] of Object.entries(manifest.exports ?? {})) {
    for (const target of new Set(typesTargets(entry))) {
      const matcher = patternToRegExp(target);
      if (!emitted.some((file) => matcher.test(file))) {
        problems.push(`exports["${subpath}"] types → ${target}: no such file in dist`);
      }
    }
  }

  const strays = emitted.filter((file) => NON_API_DECLARATION.test(file));
  if (strays.length > 0) {
    problems.push(`${strays.length} story/test declaration(s) emitted, e.g. ${strays[0]}`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const packageDir = path.resolve(process.argv[2] ?? ".");
  const problems = auditTypesOutput(packageDir);
  if (problems.length > 0) {
    const listed = problems.map((problem) => `  ✗ ${problem}`).join("\n");
    console.error(`Types output audit failed:\n${listed}`);
    console.error("Check the dts() options in vite.config.ts: declarations must be rooted at src/.");
    process.exit(1);
  }
  console.log("✓ every exports `types` path resolves to an emitted declaration; no story/test declarations");
}
