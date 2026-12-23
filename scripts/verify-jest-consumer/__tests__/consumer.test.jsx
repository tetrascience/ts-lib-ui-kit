/**
 * Real Jest (not Vitest simulating Jest) exercising the actual built,
 * packaged dist through the shipped `./jest-setup` — the class of bug this
 * guards against (Rollup keeping external dynamic `import()` as native in
 * the CJS output, invisible to `jest.mock`; a mock factory shape that's
 * silently wrong for Rollup's dynamic-import interop) can't be caught by
 * unit tests of jest-setup.tsx's exported helpers in isolation, because
 * those never go through Jest's actual module system or the kit's real
 * compiled output.
 *
 * Run via `npm test` from this directory (after `yarn build` at the repo
 * root — this depends on `dist/` existing) or `npm run verify:jest-consumer`
 * from the repo root.
 */
const fs = require("fs");
const path = require("path");
const React = require("react");
const { act, render, waitFor } = require("@testing-library/react");

const pkgDir = path.dirname(require.resolve("@tetrascience-npm/tetrascience-react-ui/package.json"));

test("sanity check: the optional peers this test proves are mockable are genuinely not installed", () => {
  expect(fs.existsSync(path.join(pkgDir, "node_modules", "plotly.js-dist"))).toBe(false);
  expect(fs.existsSync(path.join(process.cwd(), "node_modules", "plotly.js-dist"))).toBe(false);
  expect(fs.existsSync(path.join(process.cwd(), "node_modules", "@rdkit", "rdkit"))).toBe(false);
});

test("CodeBlock highlighting resolves through the shiki mock, not a broken dynamic import", async () => {
  const { CodeBlockContent } = require("@tetrascience-npm/tetrascience-react-ui/ui/code-block");
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => {
    errors.push(args);
    originalError(...args);
  };
  try {
    const { container } = render(
      React.createElement(CodeBlockContent, { code: "def f():\n    return 1", language: "python" }),
    );
    await waitFor(() => {
      expect(container.textContent).toContain("def f():");
    });
    // Stub signature: exactly one <span> per line, all color:inherit. Real
    // shiki would emit multiple differently-colored spans per line.
    const lineSpans = container.querySelectorAll("code > span.block");
    expect(lineSpans.length).toBe(2);
    for (const line of lineSpans) {
      const innerSpans = line.querySelectorAll("span");
      expect(innerSpans.length).toBe(1);
      expect(innerSpans[0].style.color).toBe("inherit");
    }
    expect(errors).toEqual([]);
  } finally {
    console.error = originalError;
  }
});

test("charts draw through ts-lib-viz without plotly.js-dist installed", async () => {
  // The Plotly loader is no longer on any chart's path, so the built package
  // must render a chart with plotly.js-dist absent. Requires the compiled
  // entry by package specifier, as a consumer would.
  const { Chart } = require("@tetrascience-npm/tetrascience-react-ui/composed/Chart");
  const { container } = render(
    React.createElement(Chart, { type: "histogram", dataSeries: [{ name: "H", x: [1, 2, 2, 3] }], title: "Peaks" }),
  );
  await waitFor(() => {
    expect(container.textContent).toContain("Peaks");
  });
});

test("MoleculeStructure mounts via the rdkit mock (rdkit is not installed here)", async () => {
  const { MoleculeStructure } = require("@tetrascience-npm/tetrascience-react-ui/composed/MoleculeStructure");
  const { container } = render(React.createElement(MoleculeStructure, { smiles: "CCO" }));
  await waitFor(() => {
    expect(container.querySelector("svg")).toBeTruthy();
  });
});

test("DataTable renders and sorts with no TanStack Table package installed", () => {
  // TanStack Table v9 publishes ESM only, which Jest's CommonJS runtime cannot
  // `require`. The kit compiles it into `dist/vendor/` instead, so the table
  // engine runs for real here with neither package present. Requiring the root
  // entry as well proves the barrel, which reaches DataTable, still loads.
  expect(fs.existsSync(path.join(process.cwd(), "node_modules", "@tanstack", "react-table"))).toBe(false);
  expect(fs.existsSync(path.join(process.cwd(), "node_modules", "@tanstack", "table-core"))).toBe(false);
  expect(fs.existsSync(path.join(pkgDir, "dist", "vendor", "@tanstack", "table-core", "LICENSE"))).toBe(true);
  // The DataTable's sort and filter engine is ESM only as well and is compiled
  // in the same way. Its package declares peers a consumer must not be made to
  // install, so it is not a dependency of the kit at all.
  const engine = ["@tetrascience-npm", "ts-lib-tesseract-tables"];
  expect(fs.existsSync(path.join(process.cwd(), "node_modules", ...engine))).toBe(false);
  expect(fs.existsSync(path.join(pkgDir, "dist", "vendor", ...engine, "LICENSE"))).toBe(true);
  expect(Object.keys(require(path.join(pkgDir, "package.json")).dependencies)).not.toContain(engine.join("/"));

  const { DataTable } = require("@tetrascience-npm/tetrascience-react-ui/ui/data-table");
  const { container } = render(
    React.createElement(DataTable, {
      enableSorting: true,
      columns: [{ accessorKey: "name", header: "Name" }],
      data: [{ name: "Bob" }, { name: "Alice" }],
    }),
  );
  const cells = () => [...container.querySelectorAll("tbody td")].map((td) => td.textContent);
  expect(cells()).toEqual(["Bob", "Alice"]);

  const header = container.querySelector("thead th");
  act(() => header.querySelector("button").click());
  expect(cells()).toEqual(["Alice", "Bob"]);
  expect(header.getAttribute("aria-sort")).toBe("ascending");

  expect(require("@tetrascience-npm/tetrascience-react-ui").DataTable).toBe(DataTable);
});
