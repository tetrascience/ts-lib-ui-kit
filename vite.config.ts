import fs from "fs";
import path from "path";

import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import dts from "vite-plugin-dts";

import pkg from "./package.json" with { type: "json" };
import { getComponentEntries } from "./scripts/build/component-entries";
import { generateZephyrMapping } from "./scripts/zephyr/storybook-zephyr-mapping";

const banner = `/*
 * tetrascience-react-ui
 * Copyright ${new Date().getFullYear()} TetraScience, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */`;

// App-only aliases — resolve the package to local src/ during dev/app build
const appAlias = {
  "@tetrascience-npm/tetrascience-react-ui/server": path.resolve(__dirname, "./src/server/index.ts"),
  "@tetrascience-npm/tetrascience-react-ui/index.css": path.resolve(__dirname, "./src/index.css"),
  "@tetrascience-npm/tetrascience-react-ui": path.resolve(__dirname, "./src/index.ts"),
};

// Shared short-path aliases — used in both app and lib modes
export const alias = {
  ...appAlias,
  "@": path.resolve(__dirname, "./src"),
};

// Dependencies compiled into the kit's own output instead of being left as an
// external import. TanStack Table v9 publishes ESM only (`"type": "module"`,
// no `require` condition), so an external `require("@tanstack/react-table")`
// in the CJS build fails under Jest's CommonJS runtime — and the root barrel
// reaches it through `DataTable`, so every Jest consumer would break, whether
// or not it renders a table. A table engine cannot be stubbed the way
// `jest-setup` stubs a highlighter, so it is inlined: Rollup transpiles it to
// CJS and tree-shakes it down to the features `DataTable` registers.
// `@tanstack/table-core` is inlined with it, being a transitive dependency and
// so never external. Their own dependencies, `@tanstack/react-store` and
// `@tanstack/store`, do ship CJS and stay external, which is why they are
// direct `dependencies`. `@tanstack/react-table` and `@tanstack/table-core`
// stay dependencies too, although their code is compiled in: the kit's `.d.ts`
// files import types from both, and a strict install (Yarn PnP) only resolves
// a package the kit declares.
//
// The DataTable's engine, `@tetrascience-npm/ts-lib-tesseract-tables`, is
// inlined the same way and for the same reason (ESM only, reached through
// `DataTable`), but by being a `devDependency`: nothing outside
// `dependencies` and `peerDependencies` is external. It cannot be a
// `dependency`. Its package declares non-optional peers on React 19, the kit
// itself, ts-lib-viz and lucide-react, for the grid components of its root
// entry, and npm would install or enforce those for every consumer, failing a
// React 18 app's install. The kit imports only its `./tanstack` adapter, which
// needs `@tanstack/table-core` alone, and none of its types reach the kit's
// public `.d.ts` files.
const inlinedNames = new Set(["@tanstack/react-table", "@tanstack/table-core"]);
const externalNames = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies)].filter(
  (name) => !inlinedNames.has(name),
);

const external = (id: string) => externalNames.some((name) => id === name || id.startsWith(`${name}/`));

const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/screenshots");
const storybookZephyrMapping = generateZephyrMapping();

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

/**
 * ts-lib-viz's theme adds an OS dark-mode block, `:root:not(.light)` under
 * `prefers-color-scheme: dark`. The kit's dark mode is the `.dark` class only, and the scoped-CSS
 * audit cannot anchor that selector, so `check:css-leaks` fails on it. Drop the block from the
 * emitted CSS. Remove this plugin once ts-lib-viz no longer ships the block.
 */
function dropVizOsDarkMode(): Plugin {
  const block =
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\.light\)\s*\{[^}]*--viz-paper[^}]*\}\s*\}/g;
  return {
    name: "drop-ts-lib-viz-os-dark-mode",
    apply: "build",
    enforce: "post",
    // Written to disk after the bundle, where the emitted CSS is final.
    writeBundle(options, bundle) {
      if (!options.dir) return;
      for (const item of Object.values(bundle)) {
        if (item.type !== "asset" || !item.fileName.endsWith(".css")) continue;
        const file = path.join(options.dir, item.fileName);
        const source = fs.readFileSync(file, "utf8");
        const next = source.replace(block, "");
        if (next !== source) fs.writeFileSync(file, next);
      }
    },
  };
}

/**
 * Every package whose code the library build compiles into `dist/vendor/`: the
 * ones `inlinedNames` takes out of `dependencies`, what they import that is not
 * a dependency of the kit, and the DataTable's engine (see the comment above
 * `inlinedNames`).
 */
const INLINED_PACKAGES = ["@tanstack/react-table", "@tanstack/table-core", "@tetrascience-npm/ts-lib-tesseract-tables"];

/**
 * Ships the licence of each inlined dependency (see `inlinedNames`) next to its
 * compiled code in `dist/vendor/`. Their MIT and Apache-2.0 licences require
 * the notice to travel with the copies, and unlike an external dependency these no longer
 * arrive in the consumer's `node_modules` with their own `LICENSE` file.
 */
function copyInlinedLicenses(): Plugin {
  return {
    name: "copy-inlined-licenses",
    apply: "build",
    writeBundle(options, bundle) {
      if (!options.dir) return;
      // `storybook build` loads this config too but drops `build.lib`, so it
      // inlines nothing and has no licence to ship. In the library build the
      // check below still fails loudly if one inlined package goes missing.
      if (!Object.keys(bundle).some((file) => file.startsWith("vendor/@tanstack/"))) return;
      for (const name of INLINED_PACKAGES) {
        const target = path.join(options.dir, "vendor", name);
        if (!fs.existsSync(target)) throw new Error(`${name} was not inlined into ${target}`);
        fs.copyFileSync(path.resolve(__dirname, "node_modules", name, "LICENSE"), path.join(target, "LICENSE"));
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    dropVizOsDarkMode(),
    copyInlinedLicenses(),
    // Must stay false at this entry count — see "Per-Component Entries" in
    // AGENTS.md for why.
    dts({
      rollupTypes: false,
    }),
  ],
  resolve: {
    alias,
    // ts-lib-viz is linked by portal and carries its own React copy; dedupe keeps one React for hooks.
    dedupe: ["react", "react-dom"],
  },
  build: {
    lib: {
      // Generated entries are spread first, hand-written ones last, so a
      // collision is resolved in the hand-written entry's favor at the
      // object-literal level — but getComponentEntries() also throws on
      // any of these keys itself, so a collision is a build failure either
      // way, never a silent drop of the hand-written entry.
      entry: {
        ...getComponentEntries(
          new Set([
            "index",
            "server",
            "telemetry",
            "providers/athena",
            "providers/snowflake",
            "providers/databricks",
            "jest-setup",
          ]),
        ),
        index: path.resolve(__dirname, "src/index.ts"),
        server: path.resolve(__dirname, "src/server/index.ts"),
        telemetry: path.resolve(__dirname, "src/telemetry/index.ts"),
        "providers/athena": path.resolve(__dirname, "src/server/providers/entries/athena.ts"),
        "providers/snowflake": path.resolve(__dirname, "src/server/providers/entries/snowflake.ts"),
        "providers/databricks": path.resolve(__dirname, "src/server/providers/entries/databricks.ts"),
        "jest-setup": path.resolve(__dirname, "src/jest-setup.tsx"),
      },
      cssFileName: "index",
      // The default names, except that an inlined dependency (see
      // `inlinedNames`) is written under `dist/vendor/` rather than
      // `dist/node_modules/`: npm and Yarn leave every `node_modules`
      // directory out of a packed tarball, so those files would not ship.
      fileName: (format, entryName) =>
        `${entryName.replaceAll("node_modules/", "vendor/")}.${format === "es" ? "js" : "cjs"}`,
    },
    rollupOptions: {
      external,
      output: {
        banner,
        globals: { react: "React", "react-dom": "ReactDOM" },
        preserveModules: true,
        preserveModulesRoot: "src",
        // Rollup's CJS output otherwise keeps external dynamic `import()`
        // calls (plotly-loader.ts, lib/shiki.ts) as native `import()` —
        // outside Jest's CJS module registry, so `jest.mock` can never
        // intercept them and Jest throws ERR_VM_DYNAMIC_IMPORT_CALLBACK_
        // MISSING_FLAG. false rewrites them to an interop-wrapped `require()`
        // instead, which Jest can mock.
        dynamicImportInCjs: false,
      },
    },
    sourcemap: true,
    emptyOutDir: true,
  },
  test: {
    projects: [
      // Unit tests — jsdom environment, with server tests overridden to node
      {
        resolve: {
          alias,
          // ts-lib-viz is linked by portal and carries its own React copy; dedupe keeps one React for hooks.
          dedupe: ["react", "react-dom"],
        },
        test: {
          name: "unit",
          globals: true,
          environment: "jsdom",
          include: [
            "src/**/*.test.ts",
            "src/**/*.test.tsx",
            "src/**/*.spec.ts",
            "src/**/*.spec.tsx",
            "scripts/**/*.test.ts",
          ],
          // Bare "node_modules" only matches a literal top-level path
          // segment, not a nested one — without "**/node_modules/**",
          // scripts/verify-jest-consumer's own npm-installed node_modules
          // (a separate project, see AGENTS.md) leaks into "scripts/**/*.test.ts".
          exclude: ["**/node_modules/**", "dist", "examples"],
          environmentMatchGlobs: [["src/server/**/*.test.ts", "node"]],
          // ts-morph's first parse loads the TS compiler; under CI + v8 coverage
          // that cold start can push the heavier zephyr AST tests past the 5s
          // default, causing intermittent timeouts. Give them headroom.
          testTimeout: 20000,
          mockReset: true,
          restoreMocks: true,
        },
      },
      // Storybook component tests — Playwright browser runner
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir: ".storybook",
            storybookScript: "yarn storybook --ci",
            // 👇 Use the environment variable you passed
            storybookUrl: process.env.SB_URL || "http://localhost:6006",
          }),
        ],
        test: {
          name: "storybook",
          // The heaviest interaction tests (PlateMapEditor form/grouping flows)
          // run ~16s on loaded CI runners under coverage instrumentation,
          // intermittently tripping the 15s default. Give them headroom.
          testTimeout: 30000,
          browser: {
            enabled: true,
            provider: "playwright",
            headless: true,
            instances: [
              {
                browser: "chromium",
              },
            ],
            viewport: { width: 1920, height: 1080 },
            // Keep failure screenshots out of src/ — `__screenshots__/*.stories.tsx`
            // directories match Storybook's stories glob and break story indexing
            screenshotDirectory: SCREENSHOT_DIR,
          },
          provide: {
            storybookZephyrMapping,
          },
          setupFiles: [".storybook/vitest.setup.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "json-summary", "html"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/*.spec.ts",
        "**/*.spec.tsx",
        "**/*.stories.ts",
        "**/*.stories.tsx",
        "**/index.ts",
        "**/index.tsx",
      ],
      // TODO: Increase all thresholds to 90% (SW-1492)
      thresholds: {
        lines: 83,
        branches: 81,
        functions: 74,
        statements: 83,
      },
    },
  },
});
