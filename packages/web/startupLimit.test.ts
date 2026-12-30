import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { startupProblems, startupSizes } from "./startupLimit";

const PACKAGES = fileURLToPath(new URL("..", import.meta.url));

it("counts the files the page loads at once, not those it loads later", () => {
  const sizes = startupSizes("index.js", [
    chunk("index.js", 100, { "web/src/main.tsx": 1 }, ["shared.js"]),
    chunk("shared.js", 50, { "web/src/shared.ts": 1 }, ["index.js"]),
    chunk("settings.js", 900, { "web/src/settings.tsx": 1 }),
  ]);

  expect(sizes).toEqual(new Map([["packages/web", 150]]));
});

it("splits a file between the packages whose code it holds", () => {
  const sizes = startupSizes("index.js", [
    chunk("index.js", 100, {
      "web/src/main.tsx": 50,
      "module-time-off/web/webModule.ts": 30,
      "../node_modules/.pnpm/@apollo+client@4/node_modules/@apollo/client/index.js": 20,
    }),
  ]);

  expect(sizes).toEqual(
    new Map([
      ["packages/web", 50],
      ["packages/module-time-off", 30],
      ["@apollo/client", 20],
    ]),
  );
});

it("accepts a core and modules within their limits", () => {
  const sizes = new Map([
    ["packages/web", 300_000],
    ["react-dom", 280_000],
    ["packages/module-time-off", 35_000],
    ["packages/module-expenses", 35_000],
  ]);

  expect(startupProblems(sizes)).toEqual([]);
});

it("names each part over its limit, and what makes the core heavy", () => {
  const sizes = new Map([
    ["react-dom", 81_000],
    ["packages/web", 500_000],
    ["packages/module-time-off", 35_001],
  ]);

  expect(startupProblems(sizes)).toEqual([
    "The core loads 581.0 kB at startup; its limit is 580 kB. Largest: packages/web 500.0 kB, react-dom 81.0 kB.",
    "packages/module-time-off loads 35.0 kB at startup; its limit is 35 kB.",
  ]);
});

function chunk(
  fileName: string,
  bytes: number,
  lengths: Record<string, number>,
  imports: string[] = [],
) {
  const modules = Object.fromEntries(
    Object.entries(lengths).map(([path, renderedLength]) => [PACKAGES + path, { renderedLength }]),
  );
  return { fileName, bytes, imports, modules };
}
