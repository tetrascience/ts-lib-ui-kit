import fs from "fs";

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  parseJUnitXML,
  extractTestCases,
  determineTestStatus,
  validateCacheFilePath,
  getCachedCycleKey,
  cacheCycleKey,
  sanitizeBranchName,
  parseReleaseTag,
  releaseFolderName,
  releaseCycleName,
  findCycleInFolder,
  resolveReleaseCycle,
  resolveCycleKey,
  buildCycleUrl,
  buildRunSummary,
  type ZephyrCycleApi,
  type JUnitTestCase,
  type JUnitTestSuite,
} from "../report-zephyr-results";

vi.mock("fs");

describe("report-zephyr-results", () => {
  describe("extractTestCases", () => {
    it("should extract test cases from a simple suite", () => {
      const suite: JUnitTestSuite = {
        "@_name": "TestSuite",
        testcase: [
          { "@_name": "test1", "@_time": "0.1" },
          { "@_name": "test2", "@_time": "0.2" },
        ],
      };

      const result = extractTestCases(suite);
      expect(result).toHaveLength(2);
      expect(result[0]["@_name"]).toBe("test1");
      expect(result[1]["@_name"]).toBe("test2");
    });

    it("should extract test cases from nested suites", () => {
      const suite: JUnitTestSuite = {
        "@_name": "ParentSuite",
        testsuite: [
          {
            "@_name": "ChildSuite",
            testcase: [{ "@_name": "nested-test", "@_time": "0.1" }],
          },
        ],
      };

      const result = extractTestCases(suite);
      expect(result).toHaveLength(1);
      expect(result[0]["@_name"]).toBe("nested-test");
    });

    it("should extract test cases from deeply nested suites", () => {
      const suite: JUnitTestSuite = {
        "@_name": "Root",
        testcase: [{ "@_name": "root-test", "@_time": "0.1" }],
        testsuite: [
          {
            "@_name": "Level1",
            testcase: [{ "@_name": "level1-test", "@_time": "0.2" }],
            testsuite: [
              {
                "@_name": "Level2",
                testcase: [{ "@_name": "level2-test", "@_time": "0.3" }],
              },
            ],
          },
        ],
      };

      const result = extractTestCases(suite);
      expect(result).toHaveLength(3);
      expect(result.map((t) => t["@_name"])).toEqual(["root-test", "level1-test", "level2-test"]);
    });
  });

  describe("determineTestStatus", () => {
    it("should return Pass for a passing test", () => {
      const testCase: JUnitTestCase = { "@_name": "passing-test", "@_time": "0.1" };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Pass");
      expect(result.comment).toBeUndefined();
    });

    it("should return Fail for a test with failure", () => {
      const testCase: JUnitTestCase = {
        "@_name": "failing-test",
        "@_time": "0.1",
        failure: [{ "@_message": "Assertion failed" }],
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Fail");
      expect(result.comment).toBe("Assertion failed");
    });

    it("should return Fail for a test with error", () => {
      const testCase: JUnitTestCase = {
        "@_name": "error-test",
        "@_time": "0.1",
        error: [{ "@_message": "Runtime error" }],
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Fail");
      expect(result.comment).toBe("Runtime error");
    });

    it("should return Not Executed for a skipped test", () => {
      const testCase: JUnitTestCase = {
        "@_name": "skipped-test",
        "@_time": "0",
        skipped: { "@_message": "Skipped by user" },
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Not Executed");
      expect(result.comment).toBe("Skipped by user");
    });

    it("should return Not Executed with default message for empty skipped", () => {
      const testCase: JUnitTestCase = {
        "@_name": "skipped-test",
        "@_time": "0",
        skipped: "",
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Not Executed");
      expect(result.comment).toBe("Test was skipped");
    });
  });

  describe("parseJUnitXML", () => {
    // Test mapping for parseJUnitXML tests
    const testMapping = {
      "src/components/Button.stories.tsx::Button renders correctly": ["SW-T123"],
      "src/components/Button.stories.tsx::Button click handler": ["SW-T124"],
      "src/components/Suite.stories.tsx::Shared test": ["SW-T100", "SW-T101"],
      "src/components/Suite.stories.tsx::Test with ID": ["SW-T200"],
      "src/components/RootSuite.stories.tsx::Root level test": ["SW-T300"],
      "src/components/Suite.stories.tsx::Timed test": ["SW-T400"],
    };

    it("should parse XML and extract test results with Zephyr IDs from story mapping", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="Button Tests" tests="2">
    <testcase classname="src/components/Button.stories.tsx" name="Button renders correctly" time="0.5"/>
    <testcase classname="src/components/Button.stories.tsx" name="Button click handler" time="0.3">
      <failure message="Expected button to be clicked"/>
    </testcase>
  </testsuite>
</testsuites>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results).toHaveLength(2);
      expect(results[0].testCaseKey).toBe("SW-T123");
      expect(results[0].status).toBe("Pass");
      expect(results[1].testCaseKey).toBe("SW-T124");
      expect(results[1].status).toBe("Fail");
    });

    it("should handle multiple Zephyr IDs in a single test from story mapping", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="Suite">
  <testcase classname="src/components/Suite.stories.tsx" name="Shared test" time="0.1"/>
</testsuite>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results).toHaveLength(2);
      expect(results[0].testCaseKey).toBe("SW-T100");
      expect(results[1].testCaseKey).toBe("SW-T101");
    });

    it("should skip test cases without Zephyr IDs in story mapping", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="Suite">
    <testcase classname="src/components/Suite.stories.tsx" name="Test without Zephyr ID" time="0.1"/>
    <testcase classname="src/components/Suite.stories.tsx" name="Test with ID" time="0.2"/>
  </testsuite>
</testsuites>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results).toHaveLength(1);
      expect(results[0].testCaseKey).toBe("SW-T200");
    });

    it("should handle testsuite at root level (without testsuites wrapper)", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="RootSuite">
  <testcase classname="src/components/RootSuite.stories.tsx" name="Root level test" time="0.5"/>
</testsuite>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results).toHaveLength(1);
      expect(results[0].testCaseKey).toBe("SW-T300");
      expect(results[0].status).toBe("Pass");
    });

    it("should return empty array for XML with no test cases", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="EmptySuite"/>
</testsuites>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results).toHaveLength(0);
    });

    it("should calculate execution time in milliseconds", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="Suite">
  <testcase classname="src/components/Suite.stories.tsx" name="Timed test" time="1.234"/>
</testsuite>`;

      const results = parseJUnitXML(xml, testMapping);
      expect(results[0].executionTime).toBe(1234);
    });
  });

  describe("validateCacheFilePath", () => {
    it("should accept valid simple filenames", () => {
      expect(() => validateCacheFilePath(".zephyr-cycle-key")).not.toThrow();
      expect(() => validateCacheFilePath("cache-file.txt")).not.toThrow();
      expect(() => validateCacheFilePath("cycle_key")).not.toThrow();
    });

    it("should reject paths with forward slashes", () => {
      expect(() => validateCacheFilePath("../parent/file")).toThrow(
        "Invalid cache file path: must be a simple filename without path separators",
      );
      expect(() => validateCacheFilePath("subdir/file")).toThrow(
        "Invalid cache file path: must be a simple filename without path separators",
      );
    });

    it("should reject paths with backslashes", () => {
      expect(() => validateCacheFilePath("..\\parent\\file")).toThrow(
        "Invalid cache file path: must be a simple filename without path separators",
      );
    });

    it("should reject paths starting with ..", () => {
      expect(() => validateCacheFilePath("..file")).toThrow(
        "Invalid cache file path: must be a simple filename without path separators",
      );
    });
  });

  describe("getCachedCycleKey", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("should return cached key when file exists and has content", () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue("SW-R100\n");

      const result = getCachedCycleKey(".zephyr-cycle-key");
      expect(result).toBe("SW-R100");
      expect(fs.existsSync).toHaveBeenCalledWith(".zephyr-cycle-key");
    });

    it("should return null when file does not exist", () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const result = getCachedCycleKey(".zephyr-cycle-key");
      expect(result).toBeNull();
    });

    it("should return null when file exists but is empty", () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue("   \n");

      const result = getCachedCycleKey(".zephyr-cycle-key");
      expect(result).toBeNull();
    });

    it("should throw for invalid cache file paths", () => {
      expect(() => getCachedCycleKey("../traversal")).toThrow();
    });
  });

  describe("cacheCycleKey", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("should write cycle key to file", () => {
      cacheCycleKey(".zephyr-cycle-key", "SW-R200");

      expect(fs.writeFileSync).toHaveBeenCalledWith(".zephyr-cycle-key", "SW-R200", "utf-8");
    });

    it("should throw for invalid cache file paths", () => {
      expect(() => cacheCycleKey("../traversal", "SW-R200")).toThrow();
      expect(fs.writeFileSync).not.toHaveBeenCalled();
    });
  });

  describe("sanitizeBranchName", () => {
    it("should keep alphanumeric characters", () => {
      expect(sanitizeBranchName("feature123")).toBe("feature123");
    });

    it("should keep hyphens and underscores", () => {
      expect(sanitizeBranchName("feature-branch_name")).toBe("feature-branch_name");
    });

    it("should keep forward slashes", () => {
      expect(sanitizeBranchName("feature/my-branch")).toBe("feature/my-branch");
    });

    it("should replace special characters with hyphens", () => {
      expect(sanitizeBranchName("feature@branch#1")).toBe("feature-branch-1");
      expect(sanitizeBranchName("branch:name")).toBe("branch-name");
      expect(sanitizeBranchName("branch name")).toBe("branch-name");
    });

    it("should handle multiple consecutive special characters", () => {
      expect(sanitizeBranchName("feature@@branch")).toBe("feature--branch");
    });
  });

  describe("determineTestStatus - edge cases", () => {
    it("should use default message when failure has no message", () => {
      const testCase: JUnitTestCase = {
        "@_name": "failing-test",
        "@_time": "0.1",
        failure: [{}],
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Fail");
      expect(result.comment).toBe("Test failed - see CI logs for details");
    });

    it("should use default message when error has no message", () => {
      const testCase: JUnitTestCase = {
        "@_name": "error-test",
        "@_time": "0.1",
        error: [{}],
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Fail");
      expect(result.comment).toBe("Test error - see CI logs for details");
    });

    it("should prioritize error over failure when both present", () => {
      const testCase: JUnitTestCase = {
        "@_name": "test",
        "@_time": "0.1",
        failure: [{ "@_message": "Failure message" }],
        error: [{ "@_message": "Error message" }],
      };
      const result = determineTestStatus(testCase);
      expect(result.status).toBe("Fail");
      expect(result.comment).toBe("Error message");
    });
  });

  describe("extractTestCases - edge cases", () => {
    it("should handle empty suite", () => {
      const suite: JUnitTestSuite = {
        "@_name": "EmptySuite",
      };
      const result = extractTestCases(suite);
      expect(result).toHaveLength(0);
    });

    it("should handle single testcase (not array)", () => {
      const suite: JUnitTestSuite = {
        "@_name": "Suite",
        testcase: { "@_name": "single-test", "@_time": "0.1" } as unknown as JUnitTestCase[],
      };
      const result = extractTestCases(suite);
      expect(result).toHaveLength(1);
      expect(result[0]["@_name"]).toBe("single-test");
    });

    it("should handle single nested testsuite (not array)", () => {
      const suite: JUnitTestSuite = {
        "@_name": "Parent",
        testsuite: {
          "@_name": "Child",
          testcase: [{ "@_name": "nested-test", "@_time": "0.1" }],
        } as unknown as JUnitTestSuite[],
      };
      const result = extractTestCases(suite);
      expect(result).toHaveLength(1);
      expect(result[0]["@_name"]).toBe("nested-test");
    });
  });

  // ==========================================================================
  // Release cycles (tag runs)
  // ==========================================================================

  type Folder = { id: number; name: string; parentId: number | null };
  type Cycle = { key: string; name: string; folderId?: number };

  /** In-memory stand-in for the Zephyr endpoints the cycle resolution touches. */
  function fakeZephyr(initial: { folders?: Folder[]; cycles?: Cycle[]; maxPageSize?: number } = {}) {
    const folders = [...(initial.folders ?? [])];
    const cycles = [...(initial.cycles ?? [])];

    const request = vi.fn(async (method: string, path: string, body?: unknown) => {
      if (method === "POST" && path === "/testcycles") {
        const { name, folderId } = body as { name: string; folderId?: number };
        const cycle = { key: `SW-R${100 + cycles.length}`, name, folderId };
        cycles.push(cycle);
        return { key: cycle.key };
      }
      if (method === "GET" && path.startsWith("/testcycles?")) {
        const query = new URLSearchParams(path.slice(path.indexOf("?") + 1));
        const inFolder = cycles.filter((c) => c.folderId === Number(query.get("folderId")));
        const startAt = Number(query.get("startAt"));
        // Like the real API, the server may return fewer items than were asked for.
        const maxResults = Math.min(Number(query.get("maxResults")), initial.maxPageSize ?? Infinity);
        return {
          values: inFolder.slice(startAt, startAt + maxResults),
          isLast: startAt + maxResults >= inFolder.length,
        };
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const listFolders = vi.fn(async () => [...folders]);
    const createFolder = vi.fn(async (_projectKey: string, name: string, _type: string, parentId: number | null) => {
      const id = 500 + folders.length;
      folders.push({ id, name, parentId });
      return id;
    });

    const client = { request, listFolders, createFolder } as unknown as ZephyrCycleApi;
    return { client, folders, cycles, request, listFolders, createFolder };
  }

  describe("parseReleaseTag", () => {
    it("should accept a release tag, bare or as a full ref", () => {
      expect(parseReleaseTag("v1.3.0")).toBe("v1.3.0");
      expect(parseReleaseTag("refs/tags/v10.20.30")).toBe("v10.20.30");
      expect(parseReleaseTag(" v1.3.0\n")).toBe("v1.3.0");
    });

    it("should reject anything that is not a full release tag", () => {
      for (const ref of ["", undefined, "main", "1.3.0", "v1.3", "v1.3.0-beta.1", "v1.3.0+build", "UXT-468-v1.3.0"]) {
        expect(parseReleaseTag(ref)).toBeNull();
      }
    });
  });

  describe("release names", () => {
    it("should name the cycle after the version", () => {
      expect(releaseCycleName("v1.3.0")).toBe("React UI Lib v1.3.0 GA");
      expect(releaseCycleName("v1.2.1")).toBe("React UI Lib v1.2.1 GA");
    });

    it("should file every minor and patch under its major's folder", () => {
      expect(releaseFolderName("v1.0.0")).toBe("React UI Lib v1.0.0");
      expect(releaseFolderName("v1.3.0")).toBe("React UI Lib v1.0.0");
      expect(releaseFolderName("v1.2.1")).toBe("React UI Lib v1.0.0");
      expect(releaseFolderName("v2.4.7")).toBe("React UI Lib v2.0.0");
      expect(releaseFolderName("v10.0.3")).toBe("React UI Lib v10.0.0");
    });
  });

  describe("resolveReleaseCycle", () => {
    beforeEach(() => {
      vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("should create the major's folder and the cycle inside it for the first release of a major", async () => {
      const zephyr = fakeZephyr({ folders: [{ id: 7, name: "React UI Lib v1.0.0", parentId: null }] });

      const result = await resolveReleaseCycle(zephyr.client, "v2.1.0");

      expect(zephyr.listFolders).toHaveBeenCalledWith("SW", "TEST_CYCLE");
      expect(zephyr.createFolder).toHaveBeenCalledWith("SW", "React UI Lib v2.0.0", "TEST_CYCLE", null);
      const folderId = zephyr.folders.find((f) => f.name === "React UI Lib v2.0.0")?.id;
      expect(zephyr.request).toHaveBeenCalledWith("POST", "/testcycles", {
        projectKey: "SW",
        name: "React UI Lib v2.1.0 GA",
        folderId,
      });
      expect(result).toEqual({
        cycleKey: "SW-R100",
        source: expect.stringContaining("newly created"),
        release: {
          tag: "v2.1.0",
          cycleName: "React UI Lib v2.1.0 GA",
          folderName: "React UI Lib v2.0.0",
        },
      });
    });

    it("should reuse the folder and the cycle on a re-run for the same tag", async () => {
      const zephyr = fakeZephyr();

      const first = await resolveReleaseCycle(zephyr.client, "v1.3.0");
      const second = await resolveReleaseCycle(zephyr.client, "v1.3.0");

      expect(second.cycleKey).toBe(first.cycleKey);
      expect(second.source).toContain("existing");
      expect(zephyr.folders).toHaveLength(1);
      expect(zephyr.cycles).toHaveLength(1);
    });

    it("should file a minor in its major's existing folder and only create the cycle", async () => {
      const zephyr = fakeZephyr({ folders: [{ id: 42, name: "React UI Lib v1.0.0", parentId: null }] });

      await resolveReleaseCycle(zephyr.client, "v1.3.0");

      expect(zephyr.createFolder).not.toHaveBeenCalled();
      expect(zephyr.cycles).toEqual([{ key: "SW-R100", name: "React UI Lib v1.3.0 GA", folderId: 42 }]);
    });

    it("should reuse a cycle QE already created under that name in the folder", async () => {
      const zephyr = fakeZephyr({
        folders: [{ id: 42, name: "React UI Lib v1.0.0", parentId: null }],
        cycles: [{ key: "SW-R1283", name: "React UI Lib v1.2.1 GA", folderId: 42 }],
      });

      const result = await resolveReleaseCycle(zephyr.client, "v1.2.1");

      expect(result.cycleKey).toBe("SW-R1283");
      expect(zephyr.cycles).toHaveLength(1);
    });

    it("should reuse a folder that was moved under a parent, preferring a root one", async () => {
      const nested = fakeZephyr({ folders: [{ id: 9, name: "React UI Lib v1.0.0", parentId: 3 }] });
      await resolveReleaseCycle(nested.client, "v1.3.0");
      expect(nested.createFolder).not.toHaveBeenCalled();
      expect(nested.cycles[0].folderId).toBe(9);

      const both = fakeZephyr({
        folders: [
          { id: 9, name: "React UI Lib v1.0.0", parentId: 3 },
          { id: 10, name: "React UI Lib v1.0.0", parentId: null },
        ],
      });
      await resolveReleaseCycle(both.client, "v1.3.0");
      expect(both.cycles[0].folderId).toBe(10);
    });

    it("should give each tag its own cycle, sharing a folder within a major", async () => {
      const zephyr = fakeZephyr();

      const a = await resolveReleaseCycle(zephyr.client, "v1.3.0");
      const b = await resolveReleaseCycle(zephyr.client, "v1.3.1");
      const c = await resolveReleaseCycle(zephyr.client, "v2.0.0");

      expect(new Set([a.cycleKey, b.cycleKey, c.cycleKey]).size).toBe(3);
      expect(zephyr.folders.map((f) => f.name)).toEqual(["React UI Lib v1.0.0", "React UI Lib v2.0.0"]);
      const [v1, v2] = zephyr.folders.map((f) => f.id);
      expect(zephyr.cycles.map((cycle) => cycle.folderId)).toEqual([v1, v1, v2]);
    });

    it("should not reuse a same-named cycle that sits outside the release folder", async () => {
      const zephyr = fakeZephyr({
        folders: [{ id: 42, name: "React UI Lib v1.0.0", parentId: null }],
        cycles: [{ key: "SW-R1", name: "React UI Lib v1.3.0 GA" }],
      });

      const result = await resolveReleaseCycle(zephyr.client, "v1.3.0");

      expect(result.cycleKey).not.toBe("SW-R1");
    });
  });

  describe("findCycleInFolder", () => {
    it("should advance by what a page returned when the API sends a short page that is not the last", async () => {
      const all = Array.from({ length: 5 }, (_, i) => ({ key: `SW-R${i}`, name: i === 4 ? "Wanted" : `Other ${i}` }));
      const request = vi.fn(async (_method: string, path: string) => {
        const startAt = Number(new URLSearchParams(path.slice(path.indexOf("?") + 1)).get("startAt"));
        return { values: all.slice(startAt, startAt + 2), isLast: startAt + 2 >= all.length };
      });
      const client = { request } as unknown as ZephyrCycleApi;

      await expect(findCycleInFolder(client, 42, "Wanted")).resolves.toBe("SW-R4");
      expect(request).toHaveBeenCalledTimes(3);
    });

    it("should page through the folder until the cycle is found", async () => {
      const cycles = Array.from({ length: 150 }, (_, i) => ({ key: `SW-R${i}`, name: `Other ${i}`, folderId: 42 }));
      cycles[149].name = "Wanted";
      const zephyr = fakeZephyr({ cycles });

      await expect(findCycleInFolder(zephyr.client, 42, "Wanted")).resolves.toBe("SW-R149");
      expect(zephyr.request).toHaveBeenCalledTimes(2);
    });

    it("should not skip cycles when the API returns pages shorter than requested", async () => {
      const cycles = Array.from({ length: 150 }, (_, i) => ({ key: `SW-R${i}`, name: `Other ${i}`, folderId: 42 }));
      // Sits in the gap a page-size step would jump over (items 40-99).
      cycles[75].name = "Wanted";
      const zephyr = fakeZephyr({ cycles, maxPageSize: 40 });

      await expect(findCycleInFolder(zephyr.client, 42, "Wanted")).resolves.toBe("SW-R75");
    });

    it("should return null when the folder has no cycle of that name", async () => {
      const zephyr = fakeZephyr({ cycles: [{ key: "SW-R1", name: "Other", folderId: 42 }] });

      await expect(findCycleInFolder(zephyr.client, 42, "Wanted")).resolves.toBeNull();
    });
  });

  describe("resolveCycleKey", () => {
    beforeEach(() => {
      vi.resetAllMocks();
      vi.spyOn(console, "log").mockImplementation(() => {});
      vi.stubEnv("ZEPHYR_CYCLE_KEY", "");
      vi.stubEnv("ZEPHYR_RELEASE_TAG", "");
      vi.stubEnv("ZEPHYR_BRANCH", "");
      vi.stubEnv("ZEPHYR_CYCLE_CACHE_FILE", ".zephyr-cycle-key");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("should prefer an explicit cycle key over a release tag", async () => {
      vi.stubEnv("ZEPHYR_CYCLE_KEY", "SW-R33");
      vi.stubEnv("ZEPHYR_RELEASE_TAG", "v1.3.0");
      const zephyr = fakeZephyr();

      const result = await resolveCycleKey(zephyr.client);

      expect(result).toEqual({ cycleKey: "SW-R33", source: "explicit (ZEPHYR_CYCLE_KEY)" });
      expect(zephyr.request).not.toHaveBeenCalled();
    });

    it("should treat a release tag as a release and never touch the cycle cache", async () => {
      vi.stubEnv("ZEPHYR_RELEASE_TAG", "v1.3.0");
      vi.stubEnv("ZEPHYR_BRANCH", "v1.3.0");
      // A key cached by a run of another tag must not be picked up.
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue("SW-R999");
      const zephyr = fakeZephyr();

      const result = await resolveCycleKey(zephyr.client);

      expect(result.cycleKey).toBe("SW-R100");
      expect(result.release?.tag).toBe("v1.3.0");
      expect(fs.readFileSync).not.toHaveBeenCalled();
      expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it("should reject a release tag that is not vX.Y.Z", async () => {
      vi.stubEnv("ZEPHYR_RELEASE_TAG", "v1.3.0-beta.1");

      await expect(resolveCycleKey(fakeZephyr().client)).rejects.toThrow("not a release tag");
    });

    it("should keep the cached find-or-create flow for feature branches", async () => {
      vi.stubEnv("ZEPHYR_BRANCH", "UXT-468-release-cycle");
      vi.mocked(fs.existsSync).mockReturnValue(false);
      const zephyr = fakeZephyr();

      const result = await resolveCycleKey(zephyr.client);

      expect(zephyr.request).toHaveBeenCalledWith("POST", "/testcycles", {
        projectKey: "SW",
        name: "React UI Lib Storybook Tests - UXT-468-release-cycle",
      });
      expect(zephyr.listFolders).not.toHaveBeenCalled();
      expect(fs.writeFileSync).toHaveBeenCalledWith(".zephyr-cycle-key", result.cycleKey, "utf-8");
      expect(result.release).toBeUndefined();
    });

    it("should reuse the cached key for a feature branch", async () => {
      vi.stubEnv("ZEPHYR_BRANCH", "UXT-468-release-cycle");
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue("SW-R77");

      const result = await resolveCycleKey(fakeZephyr().client);

      expect(result.cycleKey).toBe("SW-R77");
    });

    it("should throw when nothing identifies a cycle", async () => {
      await expect(resolveCycleKey(fakeZephyr().client)).rejects.toThrow("Unable to determine test cycle");
    });
  });

  describe("run summary", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("should link to the cycle in Zephyr", () => {
      expect(buildCycleUrl("SW-R123")).toBe(
        "https://tetrascience.atlassian.net/jira/software/projects/SW/apps/3feb7ced-1450-4676-aded-099c99bf534b/2baaeb69-15ac-4955-8eb6-e346aa1567aa#/v2/testCycle/SW-R123?projectId=11795",
      );
    });

    it("should show the release cycle key, link, folder and counts", () => {
      vi.stubEnv("GITHUB_ACTIONS_URL", "https://github.com/o/r/actions/runs/1");

      const summary = buildRunSummary(
        {
          cycleKey: "SW-R123",
          source: "newly created release cycle",
          release: {
            tag: "v1.3.0",
            cycleName: "React UI Lib v1.3.0 GA",
            folderName: "React UI Lib v1.0.0",
          },
        },
        { passed: 10, failed: 2, errors: 1 },
      );

      expect(summary).toContain("## Zephyr test cycle for v1.3.0");
      expect(summary).toContain(`[SW-R123](${buildCycleUrl("SW-R123")})`);
      expect(summary).toContain("- Name: React UI Lib v1.3.0 GA");
      expect(summary).toContain("- Folder: React UI Lib v1.0.0");
      expect(summary).toContain("Passed: 10, failed or skipped: 2, not reported (errors): 1");
      expect(summary).toContain("https://github.com/o/r/actions/runs/1");
      expect(summary).toContain("Pass **SW-R123** to QE for the v1.3.0 release.");
    });

    it("should omit the release details for a branch run", () => {
      vi.stubEnv("GITHUB_ACTIONS_URL", "");

      const summary = buildRunSummary({ cycleKey: "SW-R33", source: "explicit" }, { passed: 1, failed: 0, errors: 0 });

      expect(summary).toContain("## Zephyr test cycle\n");
      expect(summary).toContain("SW-R33");
      expect(summary).not.toContain("Folder");
      expect(summary).not.toContain("QE");
    });
  });
});
