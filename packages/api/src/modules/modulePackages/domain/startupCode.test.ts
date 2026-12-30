import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";

import { measureStartupCode } from "./startupCode";

test("counts the web entry and the files it needs at once, not those it loads later", () => {
  const entry =
    'import { shown } from "./chunks/shown.js"; const Page = () => import("./Page.js");';
  const shown = 'export { shared as shown } from "../shared.js";';
  const shared = 'import "./index.js"; export const shared = true;';

  const { startupBytes, warnings } = measureStartupCode(
    files({
      "web/index.js": entry,
      "web/chunks/shown.js": shown,
      "web/shared.js": shared,
      "web/Page.js": large(),
    }),
    "web/index.js",
  );

  expect(startupBytes).toBe(
    [entry, shown, shared].reduce((sum, code) => sum + gzipSync(code).length, 0),
  );
  expect(warnings).toEqual([]);
});

test("warns about more startup code than a module may add", () => {
  const { warnings } = measureStartupCode(files({ "web/index.js": large() }), "web/index.js");

  expect(warnings).toEqual([
    'This module adds 36 kB of code to the first page everyone loads; keep it under 35 kB. Load pages, tabs and forms with lazy(); see "The web entry" in the guide.',
  ]);
});

test("warns about a heavy shared library in startup code, but not in code loaded later", () => {
  const { warnings } = measureStartupCode(
    files({
      "web/index.js": 'import "@getbroccoli/web-sdk/ui"; import "./cards.js"; import("./Page.js");',
      "web/cards.js": 'import { t } from "@getbroccoli/web-sdk/today";',
      "web/Page.js": 'import "@getbroccoli/web-sdk/markdown";',
    }),
    "web/index.js",
  );

  expect(warnings).toEqual([
    'Every page now loads @getbroccoli/web-sdk/ui first, because the web entry needs it. Import it only from code loaded with lazy(); see "The web entry" in the guide.',
  ]);
});

test("finds a heavy shared library behind very many imports", () => {
  const { warnings } = measureStartupCode(
    files({
      "web/index.js": `${'import("./x");'.repeat(40_000)} import "@getbroccoli/web-sdk/ui";`,
    }),
    "web/index.js",
  );

  expect(warnings).toEqual([
    expect.stringContaining("Every page now loads @getbroccoli/web-sdk/ui"),
  ]);
});

test("checks the files after one too long to read", () => {
  const { warnings } = measureStartupCode(
    files({
      "web/index.js": 'import "./data.js"; import "./cards.js";',
      "web/data.js": " ".repeat(1024 * 1024),
      "web/cards.js": 'import "@getbroccoli/web-sdk/ui";',
    }),
    "web/index.js",
  );

  expect(warnings).toEqual([
    expect.stringContaining("Every page now loads @getbroccoli/web-sdk/ui"),
  ]);
});

test("counts a file it cannot read as JavaScript instead of refusing it", () => {
  const broken = "import {";

  expect(measureStartupCode(files({ "web/index.js": broken }), "web/index.js")).toEqual({
    startupBytes: gzipSync(broken).length,
    warnings: [],
  });
});

/** Code just over the limit when compressed: about 35.1 kB. */
function large() {
  return `// ${randomBytes(34_900).toString("base64")}`;
}

function files(contents: Record<string, string>) {
  return Object.entries(contents).map(([path, content]) => ({
    path,
    type: "file" as const,
    content: Buffer.from(content),
  }));
}
