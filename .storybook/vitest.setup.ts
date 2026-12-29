import { cdp, commands, page } from "@vitest/browser/context";
import { afterEach, beforeEach, expect, inject } from "vitest";

import { findMotionOutsideReach } from "./motion-audit";

type ZephyrMapping = Record<string, string[]>;

// Fail tests on ALL console warnings and errors
const originalWarn = console.warn;
const originalError = console.error;

let warnings: string[] = [];
let errors: string[] = [];

// Pattern to extract Zephyr IDs from test names: [SW-T123] or [SW-T100,SW-T101]
const ZEPHYR_ID_PATTERN = /\[([A-Z]+-T\d+(?:,[A-Z]+-T\d+)*)\]/;
const SCREENSHOT_DIR = "test-results/screenshots";

function extractLegacyZephyrIds(testName: string): string[] {
  const match = testName.match(ZEPHYR_ID_PATTERN);
  return match ? match[1].split(",").map((id) => id.trim()) : [];
}

function normalizeStoryFilePath(filePath: string): string {
  const normalizedPath = filePath.replaceAll("\\", "/");
  const srcPathIndex = normalizedPath.lastIndexOf("/src/");

  if (srcPathIndex >= 0) {
    return normalizedPath.slice(srcPathIndex + 1);
  }

  return normalizedPath.replace(/^\.\//, "");
}

function toStoryKey(filePath: string, testName: string): string {
  return `${normalizeStoryFilePath(filePath)}::${testName}`;
}

function getZephyrMapping(): ZephyrMapping {
  return (inject("storybookZephyrMapping" as never) as ZephyrMapping | undefined) ?? {};
}

function getZephyrIdsForTask(task: { name: string; file?: { filepath?: string } }): string[] {
  const legacyIds = extractLegacyZephyrIds(task.name);
  const filepath = task.file?.filepath;
  if (!filepath) return legacyIds;

  const storyKey = toStoryKey(filepath, task.name);
  const mappedIds = getZephyrMapping()[storyKey] || [];

  return [...new Set([...mappedIds, ...legacyIds])];
}

// Reduced-motion emulation for the stories that assert it (UXT-484). The
// setting is a browser-level media feature, so it is driven over CDP and
// cleared after every test that turned it on. See ./reduced-motion.ts.
let reducedMotionEmulated = false;

const emulateReducedMotion = async (reduce: boolean) => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: reduce ? "reduce" : "" }],
  });
  reducedMotionEmulated = reduce;
};

globalThis.__tsEmulateReducedMotion = emulateReducedMotion;

beforeEach(() => {
  warnings = [];
  errors = [];

  console.warn = (...args: unknown[]) => {
    const message = args.map((arg) => String(arg)).join(" ");
    warnings.push(message);
    originalWarn.apply(console, args);
  };

  console.error = (...args: unknown[]) => {
    // Ignore bare null errors from Monaco Editor (known issue in CI).
    // Monaco Editor occasionally logs console.error(null) during initialization
    // in headless browsers, and the originating stack is not reliably preserved.
    if (args.length === 1 && args[0] === null) {
      // Still log it to console, just don't fail the test.
      originalError.apply(console, args);
      return;
    }
    const message = args.map((arg) => String(arg)).join(" ");
    errors.push(message);
    originalError.apply(console, args);
  };
});

afterEach(async ({ task }) => {
  // Restore console methods BEFORE checking for warnings/errors
  // This way screenshot errors won't cause test failures
  console.warn = originalWarn;
  console.error = originalError;

  // Read before the screenshot below, while the story is still mounted.
  const motionOutsideReach = findMotionOutsideReach();

  if (reducedMotionEmulated) await emulateReducedMotion(false);

  // Capture screenshot with Zephyr ID in filename
  let zephyrIds: string[] = [];

  try {
    zephyrIds = getZephyrIdsForTask(task);
  } catch {
    zephyrIds = extractLegacyZephyrIds(task.name);
  }

  if (zephyrIds.length > 0) {
    // Take screenshot for each Zephyr ID
    for (const zephyrId of zephyrIds) {
      try {
        const screenshot = await page.screenshot({ save: false });
        await commands.writeFile(`${SCREENSHOT_DIR}/${zephyrId}.png`, screenshot, "base64");
      } catch {
        // Don't fail the test if screenshot fails - silently continue
        // Screenshots may fail in some environments
      }
    }
  }

  if (warnings.length > 0) {
    const warningList = warnings.map((w) => "  - " + w).join("\n");
    expect.fail("Test produced console warnings:\n" + warningList);
  }

  if (errors.length > 0) {
    const errorList = errors.map((e) => "  - " + e).join("\n");
    expect.fail("Test produced console errors:\n" + errorList);
  }

  if (motionOutsideReach.length > 0) {
    expect.fail(
      "These elements animate or transition without a data-slot of their own, so the " +
        "prefers-reduced-motion fallback cannot reach them (AGENTS.md › Reduced motion):\n" +
        motionOutsideReach.map((m) => "  - " + m).join("\n"),
    );
  }
});
