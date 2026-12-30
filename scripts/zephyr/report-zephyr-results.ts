/**
 * Report Storybook test execution results to Zephyr Scale
 *
 * This script:
 * 1. Parses JUnit XML reports from Vitest runs
 * 2. Extracts Zephyr test case IDs from story file parameters OR test names
 * 3. Reports test execution results (pass/fail) to a test cycle
 *
 * Zephyr ID Resolution:
 *   Story mapping: Looks up IDs from parameters.zephyr.testCaseId in story files
 *
 * Environment Variables:
 *   ZEPHYR_TOKEN - Zephyr Scale API token (required)
 *   ZEPHYR_PROJECT_KEY - Jira project key (default: 'SW')
 *   JUNIT_PATH - Path to JUnit XML file (default: 'test-results/storybook-junit.xml')
 *
 * Cycle Selection (in priority order):
 *   ZEPHYR_CYCLE_KEY - Use this existing cycle key (for main branch or workflow_dispatch)
 *   ZEPHYR_RELEASE_TAG - Release tag (`vX.Y.Z`): find-or-create the cycle
 *     `React UI Lib vX.Y.Z GA` inside its major's test-cycle folder,
 *     `React UI Lib vX.0.0` (also found or created). Looked up in Zephyr by name on
 *     every run, never read from the cache file.
 *   ZEPHYR_BRANCH + ZEPHYR_CYCLE_CACHE_FILE - Find-or-create cycle for feature branches
 *
 * Output:
 *   GITHUB_STEP_SUMMARY - When set (GitHub Actions), the cycle key, a link to it and
 *     the result counts are appended to the run summary.
 *   JIRA_BASE_URL, ZEPHYR_APP_PATH, JIRA_PROJECT_ID - Where the cycle link points
 *     (default: the Zephyr app in TetraScience's SW project)
 */

import fs from "fs";
import path from "path";

import { XMLParser } from "fast-xml-parser";
import { Node, Project, type VariableDeclaration } from "ts-morph";

import type { ZephyrClient, ZephyrScreenshot, ZephyrStep } from "ts-lib-zephyr-nodejs";

/**
 * Lazily loads the JFrog-only `ts-lib-zephyr-nodejs` package at runtime.
 *
 * The specifier is held in a variable so bundlers/Vitest can't statically
 * resolve it at module-load time — this lets the unit test suite (which only
 * exercises the pure parsing/cache helpers below) import this module even in
 * environments where the package isn't installed. The library is only actually
 * loaded when a Zephyr report run reaches the reporting code path.
 */
type ZephyrLib = typeof import("ts-lib-zephyr-nodejs");
let zephyrLibPromise: Promise<ZephyrLib> | null = null;
function getZephyrLib(): Promise<ZephyrLib> {
  const spec = "ts-lib-zephyr-nodejs";
  zephyrLibPromise ??= import(spec) as Promise<ZephyrLib>;
  return zephyrLibPromise;
}

// ============================================================================
// Story to Zephyr ID Mapping
// ============================================================================

/** Maps story key (classname::testName) to Zephyr test case IDs */
export type ZephyrMapping = { [storyKey: string]: string[] };

/**
 * Converts a PascalCase or camelCase export name to Title Case with spaces
 * E.g., "Plate96Well" -> "Plate 96 Well", "HiddenUIElements" -> "Hidden UI Elements"
 *
 * This matches Storybook's algorithm which treats consecutive capitals as acronyms.
 */
function exportNameToTestName(exportName: string): string {
  // Handle acronyms (consecutive capitals) and add spaces appropriately
  // Pattern: before a capital that's followed by lowercase (new word start),
  // or before a number, or after a number followed by letter
  return exportName
    .replace(/([a-z])([A-Z])/g, "$1 $2") // lowercase followed by uppercase: "custom" + "D" -> "custom D"
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2") // acronym followed by word: "UI" + "Elements" -> "UI Elements"
    .replace(/([a-zA-Z])(\d+)/g, "$1 $2") // letter followed by number: "Plate" + "96" -> "Plate 96"
    .replace(/(\d+)([a-zA-Z])/g, "$1 $2"); // number followed by letter: "96" + "Well" -> "96 Well"
}

/** Extracts Zephyr ID from parameters.zephyr.testCaseId if present */
function extractZephyrIdFromDeclaration(declaration: VariableDeclaration): string | undefined {
  const initializer = declaration.getInitializer();
  if (!initializer || !Node.isObjectLiteralExpression(initializer)) return undefined;

  const parametersProp = initializer.getProperty("parameters");
  if (!parametersProp || !Node.isPropertyAssignment(parametersProp)) return undefined;

  const parametersInit = parametersProp.getInitializer();
  if (!parametersInit || !Node.isObjectLiteralExpression(parametersInit)) return undefined;

  const zephyrProp = parametersInit.getProperty("zephyr");
  if (!zephyrProp || !Node.isPropertyAssignment(zephyrProp)) return undefined;

  const zephyrInit = zephyrProp.getInitializer();
  if (!zephyrInit || !Node.isObjectLiteralExpression(zephyrInit)) return undefined;

  const testCaseIdProp = zephyrInit.getProperty("testCaseId");
  if (!testCaseIdProp || !Node.isPropertyAssignment(testCaseIdProp)) return undefined;

  const testCaseIdInit = testCaseIdProp.getInitializer();
  if (!testCaseIdInit || !Node.isStringLiteral(testCaseIdInit)) return undefined;

  const value = testCaseIdInit.getLiteralText();
  return value.trim() || undefined;
}

/** Extracts the name property value from a story object if present */
function extractNameFromStory(declaration: VariableDeclaration): string | undefined {
  const initializer = declaration.getInitializer();
  if (!initializer || !Node.isObjectLiteralExpression(initializer)) return undefined;

  const nameProp = initializer.getProperty("name");
  if (!nameProp || !Node.isPropertyAssignment(nameProp)) return undefined;

  const nameInit = nameProp.getInitializer();
  if (!nameInit || !Node.isStringLiteral(nameInit)) return undefined;

  return nameInit.getLiteralText();
}

/** Recursively finds all story files in a directory */
function findStoryFiles(dir: string): string[] {
  const storyFiles: string[] = [];
  if (!fs.existsSync(dir)) return storyFiles;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      storyFiles.push(...findStoryFiles(fullPath));
    } else if (entry.name.endsWith(".stories.tsx")) {
      storyFiles.push(fullPath);
    }
  }
  return storyFiles;
}

/** CSF2 export info containing optional storyName and zephyrId */
type CSF2ExportInfo = { storyName?: string; zephyrId?: string };

/** Extracts Zephyr ID from CSF2 parameters object: { zephyr: { testCaseId: "..." } } */
function extractZephyrIdFromParametersObject(parametersExpr: Node): string | undefined {
  if (!Node.isObjectLiteralExpression(parametersExpr)) return undefined;

  const zephyrProp = parametersExpr.getProperty("zephyr");
  if (!zephyrProp || !Node.isPropertyAssignment(zephyrProp)) return undefined;

  const zephyrInit = zephyrProp.getInitializer();
  if (!zephyrInit || !Node.isObjectLiteralExpression(zephyrInit)) return undefined;

  const testCaseIdProp = zephyrInit.getProperty("testCaseId");
  if (!testCaseIdProp || !Node.isPropertyAssignment(testCaseIdProp)) return undefined;

  const testCaseIdInit = testCaseIdProp.getInitializer();
  if (!testCaseIdInit || !Node.isStringLiteral(testCaseIdInit)) return undefined;

  return testCaseIdInit.getLiteralText();
}

/** Parses CSF2 style property assignments: ExportName.storyName and ExportName.parameters */
function parseCSF2Exports(
  sourceFile: ReturnType<Project["createSourceFile"]>,
  exportedNames: Set<string>,
): Map<string, CSF2ExportInfo> {
  const csf2Exports = new Map<string, CSF2ExportInfo>();

  for (const statement of sourceFile.getStatements()) {
    if (!Node.isExpressionStatement(statement)) continue;
    const expr = statement.getExpression();
    if (!Node.isBinaryExpression(expr)) continue;

    const left = expr.getLeft();
    if (!Node.isPropertyAccessExpression(left)) continue;

    const objectName = left.getExpression().getText();
    const propertyName = left.getName();

    // Skip if not an exported name
    if (!exportedNames.has(objectName)) continue;

    const right = expr.getRight();
    const entry = csf2Exports.get(objectName) || {};

    if (propertyName === "storyName" && Node.isStringLiteral(right)) {
      entry.storyName = right.getLiteralText();
      csf2Exports.set(objectName, entry);
    } else if (propertyName === "parameters") {
      const zephyrId = extractZephyrIdFromParametersObject(right);
      if (zephyrId) {
        entry.zephyrId = zephyrId;
        csf2Exports.set(objectName, entry);
      }
    }
  }

  return csf2Exports;
}

/**
 * Generates a mapping from story keys to Zephyr test case IDs
 * Story key format: "path/to/file.stories.tsx::Test Name"
 */
export function generateZephyrMapping(): ZephyrMapping {
  const mapping: ZephyrMapping = {};
  const srcDir = path.join(process.cwd(), "src");
  const storyFiles = findStoryFiles(srcDir);

  console.log(`[INFO] Generating Zephyr mapping from ${storyFiles.length} story files...`);

  for (const filePath of storyFiles) {
    const content = fs.readFileSync(filePath, "utf-8");
    const relativePath = path.relative(process.cwd(), filePath);

    // Parse with ts-morph
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("temp.tsx", content);

    // Find all exported variable declarations
    const exportedDeclarations = sourceFile.getExportedDeclarations();
    const exportedNames = new Set(exportedDeclarations.keys());

    // CSF3: Process typed Story declarations with inline parameters
    for (const [exportName, declarations] of exportedDeclarations) {
      // Skip default export, meta, and Template
      if (exportName === "default" || exportName === "meta" || exportName === "Template") continue;

      for (const decl of declarations) {
        if (!Node.isVariableDeclaration(decl)) continue;

        // Check if it's a Story type
        const typeNode = decl.getTypeNode();
        if (!typeNode) continue;
        const typeText = typeNode.getText();
        if (!typeText.includes("Story") && !typeText.includes("StoryObj")) continue;

        // Extract Zephyr ID from parameters.zephyr.testCaseId
        const zephyrId = extractZephyrIdFromDeclaration(decl);
        if (!zephyrId) continue;

        // Get test name (from name property or convert export name)
        const nameFromStory = extractNameFromStory(decl);
        const testName = nameFromStory || exportNameToTestName(exportName);

        // Create story key in format: "path/to/file.stories.tsx::Test Name"
        const storyKey = `${relativePath}::${testName}`;
        mapping[storyKey] = [zephyrId];
      }
    }

    // CSF2: Process ExportName.parameters = { zephyr: { testCaseId: "..." } } pattern
    const csf2Exports = parseCSF2Exports(sourceFile, exportedNames);

    // Add CSF2 entries to mapping
    for (const [exportName, { storyName, zephyrId }] of csf2Exports) {
      if (!zephyrId) continue;
      const testName = storyName || exportNameToTestName(exportName);
      const storyKey = `${relativePath}::${testName}`;
      // Only add if not already in mapping (CSF3 takes precedence)
      if (!mapping[storyKey]) {
        mapping[storyKey] = [zephyrId];
      }
    }
  }

  console.log(`[INFO] Generated mapping with ${Object.keys(mapping).length} entries\n`);
  return mapping;
}

// ============================================================================
// TypeScript Types for JUnit XML Schema
// ============================================================================

/** Represents a failure element in a test case */
export interface JUnitFailure {
  "@_message"?: string;
  "@_type"?: string;
  "#text"?: string;
}

/** Represents an error element in a test case */
export interface JUnitError {
  "@_message"?: string;
  "@_type"?: string;
  "#text"?: string;
}

/** Represents a skipped element in a test case */
export interface JUnitSkipped {
  "@_message"?: string;
}

/** Represents a single test case in JUnit XML */
export interface JUnitTestCase {
  "@_name": string;
  "@_classname"?: string;
  "@_time": string;
  failure?: JUnitFailure | JUnitFailure[];
  error?: JUnitError | JUnitError[];
  skipped?: JUnitSkipped | "";
}

/** Represents a test suite in JUnit XML */
export interface JUnitTestSuite {
  "@_name"?: string;
  "@_tests"?: string;
  "@_failures"?: string;
  "@_errors"?: string;
  "@_skipped"?: string;
  "@_time"?: string;
  testcase?: JUnitTestCase | JUnitTestCase[];
  testsuite?: JUnitTestSuite | JUnitTestSuite[];
}

/** Root structure of JUnit XML */
interface JUnitXML {
  testsuites?: {
    testsuite?: JUnitTestSuite | JUnitTestSuite[];
  };
  testsuite?: JUnitTestSuite;
}

// ============================================================================
// Application Types
// ============================================================================

interface TestResult {
  testCaseKey: string;
  status: "Pass" | "Fail" | "Not Executed";
  executionTime: number;
  comment?: string;
}

// ============================================================================
// Configuration
// ============================================================================

const ZEPHYR_BASE_URL = "https://api.zephyrscale.smartbear.com/v2";
const PROJECT_KEY = process.env.ZEPHYR_PROJECT_KEY || "SW";
const JIRA_BASE_URL = (process.env.JIRA_BASE_URL || "https://tetrascience.atlassian.net").replace(/\/+$/, "");
const JUNIT_PATH = process.env.JUNIT_PATH || "test-results/storybook-junit.xml";

/** Directory where the Storybook vitest setup writes per-story screenshots (`<zephyrId>.png`). */
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "test-results/screenshots";

function getZephyrToken(): string {
  const token = process.env.ZEPHYR_TOKEN;
  if (!token) {
    console.error("[ERROR] ZEPHYR_TOKEN environment variable is required");
    process.exit(1);
  }
  return token;
}

/**
 * Builds the shared Zephyr API client. All HTTP (auth headers, timeouts, error
 * surfacing, execution/step endpoints) is delegated to `ts-lib-zephyr-nodejs`.
 * `cycleKey` is resolved per-run and passed on each `postExecution` call, so a
 * placeholder is fine here.
 */
async function createZephyrClient(): Promise<ZephyrClient> {
  const { ZephyrClient } = await getZephyrLib();
  return new ZephyrClient({
    baseUrl: ZEPHYR_BASE_URL,
    apiToken: getZephyrToken(),
    projectKey: PROJECT_KEY,
    cycleKey: "",
  });
}

/** Gets the GitHub Actions run URL from environment variable */
function getGitHubActionsUrl(): string | null {
  // GITHUB_ACTIONS_URL is set by the workflow to point to the correct run
  // (the Storybook Tests run, not the report workflow)
  return process.env.GITHUB_ACTIONS_URL || null;
}

/**
 * Resolves the on-disk path to a test case's screenshot, or null when absent.
 * The Storybook vitest setup (`.storybook/vitest.setup.ts`) captures one PNG per
 * story named `<zephyrId>.png`; CI ships this directory alongside the JUnit report.
 */
function findScreenshotPath(testCaseKey: string): string | null {
  const p = path.resolve(process.cwd(), SCREENSHOT_DIR, `${testCaseKey}.png`);
  return fs.existsSync(p) ? p : null;
}

/** Validates that a cache file path is safe (no path traversal) */
export function validateCacheFilePath(cacheFile: string): void {
  if (cacheFile.includes("/") || cacheFile.includes("\\") || cacheFile.startsWith("..")) {
    throw new Error("Invalid cache file path: must be a simple filename without path separators");
  }
}

/** Reads a cached cycle key from the cache file, if it exists */
export function getCachedCycleKey(cacheFile: string): string | null {
  validateCacheFilePath(cacheFile);
  if (fs.existsSync(cacheFile)) {
    const key = fs.readFileSync(cacheFile, "utf-8").trim();
    if (key) return key;
  }
  return null;
}

/** Writes a cycle key to the cache file for future runs */
export function cacheCycleKey(cacheFile: string, cycleKey: string): void {
  validateCacheFilePath(cacheFile);
  fs.writeFileSync(cacheFile, cycleKey, "utf-8");
}

/** Sanitizes a branch name for use in cycle names */
export function sanitizeBranchName(branch: string): string {
  return branch.replace(/[^a-zA-Z0-9\-_/]/g, "-");
}

/** The slice of `ZephyrClient` that cycle resolution uses (kept structural so tests can fake it). */
export interface ZephyrCycleApi {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
  listFolders(
    projectKey: string,
    folderType: "TEST_CYCLE",
  ): Promise<Array<{ id: number; name: string; parentId: number | null }>>;
  createFolder(projectKey: string, name: string, folderType: "TEST_CYCLE", parentId: number | null): Promise<number>;
}

export interface ResolvedCycle {
  cycleKey: string;
  source: string;
  /** Set when the run reports a release: the tag, and the cycle and folder it was filed under. */
  release?: { tag: string; cycleName: string; folderName: string };
}

/**
 * Creates a new test cycle and returns its key.
 * The library's `ZephyrClient` has no cycle-creation method, so we use its generic
 * `request()` — this still routes through the shared auth/timeout/error handling.
 */
async function createTestCycle(client: ZephyrCycleApi, name: string, folderId?: number): Promise<string> {
  const data = await client.request<{ key: string }>("POST", "/testcycles", {
    projectKey: PROJECT_KEY,
    name,
    ...(folderId === undefined ? {} : { folderId }),
  });
  return data.key;
}

/**
 * Returns the release tag (`vX.Y.Z`) a ref names, or null when it is not one.
 * Accepts the bare tag or `refs/tags/vX.Y.Z`. Prerelease and build suffixes are
 * rejected on purpose: only a full release gets a QE handoff cycle.
 */
export function parseReleaseTag(ref: string | undefined): string | null {
  const tag = ref?.trim().replace(/^refs\/tags\//, "") ?? "";
  return /^v\d+\.\d+\.\d+$/.test(tag) ? tag : null;
}

/**
 * Test-cycle folder a release's cycle is filed under. QE keeps one folder per major,
 * named for the major's first release, and files every minor and patch inside it:
 * v1.3.0 and v1.2.1 both go in `React UI Lib v1.0.0`.
 */
export function releaseFolderName(tag: string): string {
  const major = tag.replace(/^v/, "").split(".")[0];
  return `React UI Lib v${major}.0.0`;
}

/** Name of the cycle holding a release's Storybook results, as QE names its release cycles. */
export function releaseCycleName(tag: string): string {
  return `React UI Lib ${tag} GA`;
}

/**
 * Finds the TEST_CYCLE folder for a release's major, creating it at the root when
 * missing (the first release of a new major). A folder of that name is reused
 * wherever it sits (root preferred), so a folder QE has moved under a parent is not
 * duplicated at the root.
 */
export async function findOrCreateReleaseFolder(client: ZephyrCycleApi, tag: string): Promise<number> {
  const name = releaseFolderName(tag);
  const matches = (await client.listFolders(PROJECT_KEY, "TEST_CYCLE")).filter((f) => f.name === name);
  const existing = matches.find((f) => f.parentId === null) ?? matches[0];
  if (existing) {
    console.log(`[INFO] Using test-cycle folder: ${name} (id ${existing.id})`);
    return existing.id;
  }
  const id = await client.createFolder(PROJECT_KEY, name, "TEST_CYCLE", null);
  console.log(`[SUCCESS] Created test-cycle folder: ${name} (id ${id})`);
  return id;
}

const CYCLE_PAGE_SIZE = 100;

/** Finds a cycle by exact name inside a folder; null when the folder has none. */
export async function findCycleInFolder(
  client: ZephyrCycleApi,
  folderId: number,
  name: string,
): Promise<string | null> {
  let startAt = 0;
  for (;;) {
    const page = await client.request<{ values?: Array<{ key: string; name: string }>; isLast?: boolean }>(
      "GET",
      `/testcycles?projectKey=${PROJECT_KEY}&folderId=${folderId}&startAt=${startAt}&maxResults=${CYCLE_PAGE_SIZE}`,
    );
    const values = page.values ?? [];
    const match = values.find((cycle) => cycle.name === name);
    if (match) return match.key;
    if (page.isLast !== false || values.length === 0) return null;
    // By what came back, not by what was asked for: the API may return a short page that is not the last.
    startAt += values.length;
  }
}

/**
 * Resolves the cycle for a release tag: the cycle `React UI Lib vX.Y.Z GA` inside
 * its major's folder, `React UI Lib vX.0.0`. Both are looked up in Zephyr by name
 * and created only when missing, so a re-run for the same tag reuses them, and a
 * run for another tag shares the folder but never the cycle (no cache file is
 * involved). A cycle QE already created under that name in the folder is reused.
 */
export async function resolveReleaseCycle(client: ZephyrCycleApi, tag: string): Promise<ResolvedCycle> {
  const folderName = releaseFolderName(tag);
  const cycleName = releaseCycleName(tag);
  const release = { tag, cycleName, folderName };

  const folderId = await findOrCreateReleaseFolder(client, tag);
  const existingKey = await findCycleInFolder(client, folderId, cycleName);
  if (existingKey) {
    return { cycleKey: existingKey, source: `existing release cycle "${cycleName}"`, release };
  }

  console.log(`[INFO] Creating test cycle: ${cycleName}`);
  const cycleKey = await createTestCycle(client, cycleName, folderId);
  console.log(`[SUCCESS] Created test cycle: ${cycleKey}`);
  return { cycleKey, source: `newly created release cycle "${cycleName}"`, release };
}

/**
 * Determines which test cycle to use based on environment variables.
 * Returns the cycle key (existing or newly created) and the source.
 */
export async function resolveCycleKey(client: ZephyrCycleApi): Promise<ResolvedCycle> {
  const cycleKey = process.env.ZEPHYR_CYCLE_KEY?.trim();
  const releaseTag = process.env.ZEPHYR_RELEASE_TAG?.trim();
  const branch = process.env.ZEPHYR_BRANCH?.trim();
  const cacheFile = process.env.ZEPHYR_CYCLE_CACHE_FILE || ".zephyr-cycle-key";

  // Priority 1: Explicit cycle key (main branch or workflow_dispatch)
  if (cycleKey) {
    return { cycleKey, source: "explicit (ZEPHYR_CYCLE_KEY)" };
  }

  // Priority 2: Release tag - a named cycle inside that release's major folder
  if (releaseTag) {
    const tag = parseReleaseTag(releaseTag);
    if (!tag) throw new Error(`ZEPHYR_RELEASE_TAG is not a release tag (expected vX.Y.Z): ${releaseTag}`);
    return resolveReleaseCycle(client, tag);
  }

  // Priority 3: Feature branch - check cache first, then create new cycle
  if (branch) {
    const cachedKey = getCachedCycleKey(cacheFile);
    if (cachedKey) {
      return { cycleKey: cachedKey, source: `cache (${cacheFile})` };
    }

    // Create new cycle for this branch (sanitize branch name for safety)
    const safeBranch = sanitizeBranchName(branch);
    const cycleName = `React UI Lib Storybook Tests - ${safeBranch}`;
    console.log(`[INFO] Creating test cycle: ${cycleName}`);
    const newKey = await createTestCycle(client, cycleName);
    console.log(`[SUCCESS] Created test cycle: ${newKey}`);

    // Cache the key for subsequent runs
    cacheCycleKey(cacheFile, newKey);
    console.log(`[INFO] Cached cycle key to: ${cacheFile}\n`);

    return { cycleKey: newKey, source: "newly created" };
  }

  throw new Error("Unable to determine test cycle. Set ZEPHYR_CYCLE_KEY, ZEPHYR_RELEASE_TAG or ZEPHYR_BRANCH");
}

/**
 * Where the Zephyr Scale app sits inside a Jira project, and the numeric id of the
 * `SW` project it opens. Both are fixed for TetraScience's site and are what the
 * app's own "copy link" produces; override them for another site or project.
 */
const ZEPHYR_APP_PATH =
  process.env.ZEPHYR_APP_PATH || "apps/3feb7ced-1450-4676-aded-099c99bf534b/2baaeb69-15ac-4955-8eb6-e346aa1567aa";
const JIRA_PROJECT_ID = process.env.JIRA_PROJECT_ID || "11795";

/** Link to a test cycle in the Zephyr Scale app inside Jira. */
export function buildCycleUrl(cycleKey: string): string {
  return (
    `${JIRA_BASE_URL}/jira/software/projects/${PROJECT_KEY}/${ZEPHYR_APP_PATH}` +
    `#/v2/testCycle/${encodeURIComponent(cycleKey)}?projectId=${JIRA_PROJECT_ID}`
  );
}

export interface ReportCounts {
  passed: number;
  failed: number;
  errors: number;
}

/**
 * Markdown for the workflow run summary: the cycle key and a link to it, so
 * whoever cut the release can hand the cycle to QE without opening the logs.
 */
export function buildRunSummary(cycle: ResolvedCycle, counts: ReportCounts): string {
  const { source, release } = cycle;
  // A manual dispatch passes the cycle key in by hand; keep only what a key can
  // hold, so it can't close the link and add markdown of its own to the summary.
  const cycleKey = cycle.cycleKey.replace(/[^\w-]/g, "");
  const lines = [
    release ? `## Zephyr test cycle for ${release.tag}` : "## Zephyr test cycle",
    "",
    `**Cycle:** [${cycleKey}](${buildCycleUrl(cycleKey)})`,
    "",
  ];
  if (release) {
    lines.push(`- Name: ${release.cycleName}`, `- Folder: ${release.folderName}`);
  }
  lines.push(
    `- Source: ${source}`,
    `- Passed: ${counts.passed}, failed or skipped: ${counts.failed}, not reported (errors): ${counts.errors}`,
  );
  const ciUrl = getGitHubActionsUrl();
  if (ciUrl) lines.push(`- Storybook test run: ${ciUrl}`);
  if (release) lines.push("", `Pass **${cycleKey}** to QE for the ${release.tag} release.`);
  return `${lines.join("\n")}\n`;
}

/** Appends the summary to the GitHub Actions run summary; a no-op outside Actions. */
function writeRunSummary(cycle: ResolvedCycle, counts: ReportCounts): void {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryFile) return;
  try {
    fs.appendFileSync(summaryFile, buildRunSummary(cycle, counts), "utf-8");
  } catch (error) {
    console.warn("[WARN] Could not write the run summary:", error instanceof Error ? error.message : String(error));
  }
}

// ============================================================================
// JUnit XML Parsing
// ============================================================================

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  isArray: (name) => ["testcase", "testsuite", "failure", "error"].includes(name),
});

/** Extracts all test cases from a test suite, including nested suites */
export function extractTestCases(suite: JUnitTestSuite): JUnitTestCase[] {
  const testCases: JUnitTestCase[] = [];

  // Add direct test cases
  if (suite.testcase) {
    const cases = Array.isArray(suite.testcase) ? suite.testcase : [suite.testcase];
    testCases.push(...cases);
  }

  // Recursively extract from nested test suites
  if (suite.testsuite) {
    const nestedSuites = Array.isArray(suite.testsuite) ? suite.testsuite : [suite.testsuite];
    for (const nestedSuite of nestedSuites) {
      testCases.push(...extractTestCases(nestedSuite));
    }
  }

  return testCases;
}

/** Determines the test status based on failure/error/skipped elements */
export function determineTestStatus(testCase: JUnitTestCase): { status: TestResult["status"]; comment?: string } {
  const hasFailure = testCase.failure !== undefined;
  const hasError = testCase.error !== undefined;
  const hasSkipped = testCase.skipped !== undefined;

  if (hasFailure || hasError) {
    const failureMessage = hasError
      ? Array.isArray(testCase.error)
        ? testCase.error[0]?.["@_message"]
        : testCase.error?.["@_message"]
      : Array.isArray(testCase.failure)
        ? testCase.failure[0]?.["@_message"]
        : testCase.failure?.["@_message"];

    return {
      status: "Fail",
      comment:
        failureMessage || (hasError ? "Test error - see CI logs for details" : "Test failed - see CI logs for details"),
    };
  }

  if (hasSkipped) {
    const skipMessage = typeof testCase.skipped === "object" ? testCase.skipped["@_message"] : undefined;
    return {
      status: "Not Executed",
      comment: skipMessage || "Test was skipped",
    };
  }

  return { status: "Pass" };
}

/** Parses JUnit XML content and extracts test results with Zephyr IDs */
export function parseJUnitXML(xmlContent: string, mappingOverride?: ZephyrMapping): TestResult[] {
  const results: TestResult[] = [];

  // Use provided mapping or generate from story files (parameters.zephyr.testCaseId)
  const mapping = mappingOverride ?? generateZephyrMapping();

  const parsed = xmlParser.parse(xmlContent) as JUnitXML;

  // Collect all test suites from various possible structures
  const allSuites: JUnitTestSuite[] = [];

  if (parsed.testsuites?.testsuite) {
    const suites = Array.isArray(parsed.testsuites.testsuite)
      ? parsed.testsuites.testsuite
      : [parsed.testsuites.testsuite];
    allSuites.push(...suites);
  }

  if (parsed.testsuite) {
    const suites = Array.isArray(parsed.testsuite) ? parsed.testsuite : [parsed.testsuite];
    allSuites.push(...suites);
  }

  // Extract all test cases from all suites
  const allTestCases = allSuites.flatMap(extractTestCases);

  // Process each test case
  for (const testCase of allTestCases) {
    const testName = testCase["@_name"];
    const classname = testCase["@_classname"] || "";
    const time = testCase["@_time"];

    // Look up Zephyr ID from story mapping (parameters.zephyr.testCaseId)
    const storyKey = `${classname}::${testName}`;
    const ids: string[] = mapping[storyKey] || [];

    // Skip if no Zephyr IDs found
    if (ids.length === 0) continue;

    const { status, comment } = determineTestStatus(testCase);

    for (const id of ids) {
      results.push({
        testCaseKey: id.trim(),
        status,
        executionTime: Math.round(parseFloat(time) * 1000),
        comment,
      });
    }
  }

  return results;
}

/** Builds the execution comment: result message + CI run link. */
function buildExecutionComment(result: TestResult, stripAnsi: (text: string) => string): string {
  const commentParts: string[] = [];
  if (result.comment) commentParts.push(stripAnsi(result.comment));

  const githubUrl = getGitHubActionsUrl();
  if (githubUrl) commentParts.push(`View CI run: ${githubUrl}`);

  return commentParts.join("\n\n");
}

/**
 * Reports one test execution to Zephyr and embeds the captured story screenshot
 * into every step of that execution.
 *
 * Flow (mirrors the library's own StorybookZephyrReporter):
 *   1. POST the execution (creates it + baseline testScriptResults).
 *   2. Look up the test case's step count and attach the same PNG to each step via
 *      `buildStepsPayload` (base64 `<img>` embedded in each step's actualResult).
 *   3. PUT the step payload onto the execution.
 * Skipped ("Not Executed") tests get no step-image PUT.
 */
async function reportTestExecution(client: ZephyrClient, cycleKey: string, result: TestResult): Promise<void> {
  const { buildStepsPayload, stripAnsi } = await getZephyrLib();
  const comment = buildExecutionComment(result, stripAnsi);
  const stepCount = Math.max(1, await client.getStepCount(result.testCaseKey));

  const { key: executionKey } = await client.postExecution(
    PROJECT_KEY,
    result.testCaseKey,
    cycleKey,
    result.status,
    comment,
    // actualResult: the last step's baseline result before screenshots are merged in
    result.status === "Pass" ? "Story rendered successfully" : (result.comment ?? result.status),
    result.executionTime,
    stepCount,
  );

  // Embed the captured screenshot into every step (per-step evidence).
  if (result.status === "Not Executed" || !executionKey) return;

  const screenshotPath = findScreenshotPath(result.testCaseKey);
  if (!screenshotPath) return;

  const failed = result.status === "Fail";
  const localSteps: ZephyrStep[] = Array.from({ length: stepCount }, () => ({
    title: result.testCaseKey,
    failed,
    ...(failed && result.comment ? { errorMessage: stripAnsi(result.comment) } : {}),
  }));
  const screenshots: ZephyrScreenshot[] = Array.from({ length: stepCount }, (_, i) => ({
    stepIndex: i,
    filePath: screenshotPath,
  }));

  const steps = buildStepsPayload(stepCount, localSteps, screenshots);
  await client.putExecutionSteps(executionKey, steps);
}

async function main(): Promise<void> {
  const junitPath = path.resolve(process.cwd(), JUNIT_PATH);
  console.log(`[INFO] Reading JUnit XML from: ${junitPath}\n`);

  if (!fs.existsSync(junitPath)) {
    console.error(`[ERROR] JUnit XML file not found: ${junitPath}`);
    process.exit(1);
  }

  const xmlContent = fs.readFileSync(junitPath, "utf-8");
  const results = parseJUnitXML(xmlContent);

  console.log(`[INFO] Found ${results.length} test results with Zephyr IDs\n`);

  if (results.length === 0) {
    console.log("[INFO] No test results with Zephyr IDs found. Skipping report.");
    return;
  }

  const client = await createZephyrClient();

  // Determine the test cycle to use
  const cycle = await resolveCycleKey(client);
  const { cycleKey, source } = cycle;
  console.log(`[INFO] Using test cycle: ${cycleKey} (${source})\n`);

  let passCount = 0,
    failCount = 0,
    errorCount = 0;

  for (const result of results) {
    try {
      await reportTestExecution(client, cycleKey, result);
      if (result.status === "Pass") passCount++;
      else failCount++;
      console.log(`  [${result.status.toUpperCase()}] ${result.testCaseKey}`);
    } catch {
      console.error(`  [ERROR] ${result.testCaseKey}: Failed to report`);
      errorCount++;
    }
  }

  console.log("\n=====================================");
  console.log(`[INFO] Report complete!`);
  console.log(`  Test Cycle: ${cycleKey}`);
  console.log(`  Passed: ${passCount}, Failed: ${failCount}, Errors: ${errorCount}`);
  writeRunSummary(cycle, { passed: passCount, failed: failCount, errors: errorCount });
  if (errorCount > 0) process.exit(1);
}

// Only run main when script is executed directly (not imported for testing)
if (process.env.NODE_ENV !== "test" && process.argv[1]?.includes("report-zephyr-results")) {
  main().catch((error) => {
    console.error("[ERROR] Fatal error occurred:", error);
    process.exit(1);
  });
}
