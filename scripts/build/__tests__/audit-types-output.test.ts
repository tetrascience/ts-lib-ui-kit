import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { auditTypesOutput } from "../audit-types-output";

describe("auditTypesOutput", () => {
  let packageDir: string;

  const write = (file: string, content = "") => {
    const full = path.join(packageDir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };

  beforeEach(() => {
    packageDir = fs.mkdtempSync(path.join(os.tmpdir(), "types-output-"));
    write(
      "package.json",
      JSON.stringify({
        exports: {
          ".": { import: { types: "./dist/index.d.ts" }, require: { types: "./dist/index.d.ts" } },
          "./ui/*": { types: "./dist/components/ui/*.d.ts" },
          "./index.css": "./dist/index.css",
        },
      }),
    );
  });

  afterEach(() => {
    fs.rmSync(packageDir, { recursive: true, force: true });
  });

  it("passes when every types path, literal or wildcard, is emitted", () => {
    write("dist/index.d.ts");
    write("dist/components/ui/button.d.ts");
    expect(auditTypesOutput(packageDir)).toEqual([]);
  });

  it("reports each missing types path once when declarations land under dist/src", () => {
    write("dist/src/index.d.ts");
    write("dist/src/components/ui/button.d.ts");
    expect(auditTypesOutput(packageDir)).toEqual([
      'exports["."] types → ./dist/index.d.ts: no such file in dist',
      'exports["./ui/*"] types → ./dist/components/ui/*.d.ts: no such file in dist',
    ]);
  });

  it("reports story and test declarations", () => {
    write("dist/index.d.ts");
    write("dist/components/ui/button.d.ts");
    write("dist/components/ui/button.stories.d.ts");
    write("dist/lib/__tests__/shiki.test.d.ts");
    expect(auditTypesOutput(packageDir)).toEqual([expect.stringContaining("2 story/test declaration(s) emitted")]);
  });
});
