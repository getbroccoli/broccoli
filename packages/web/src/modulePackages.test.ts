import { defineWebModule } from "@getbroccoli/web-sdk/module";
import { expect, it, vi } from "vitest";

import { loadModulePackages, parseModulePackages } from "./modulePackages";

const fleet = {
  id: "acme.fleet",
  version: "2.0.0",
  entry: "/module-packages/fleet/web/index.js",
  stylesheet: "/module-packages/fleet/web/styles.css",
};
const jobs = { id: "acme.jobs", version: "1.0.0", entry: "/module-packages/jobs/web/index.js" };

it("reads an absent metadata element as an empty selection", () => {
  expect(parseModulePackages(null)).toEqual([]);
});

it("reads package descriptors in their listed order", () => {
  expect(parseModulePackages(JSON.stringify([jobs, fleet]))).toEqual([jobs, fleet]);
});

it.each([
  ["invalid JSON", "{"],
  ["a missing entry", JSON.stringify([{ id: fleet.id }])],
  ["a missing version", JSON.stringify([{ id: fleet.id, entry: fleet.entry }])],
  [
    "an absolute entry URL",
    JSON.stringify([{ ...fleet, entry: "https://x/module-packages/a.js" }]),
  ],
  [
    "a protocol-relative entry URL",
    JSON.stringify([{ ...fleet, entry: "//host/module-packages/a.js" }]),
  ],
  ["an entry outside the package path", JSON.stringify([{ ...fleet, entry: "/assets/x.js" }])],
  [
    "a stylesheet outside the package path",
    JSON.stringify([{ ...fleet, stylesheet: "/assets/x.css" }]),
  ],
])("refuses metadata with %s", (_, content) => {
  expect(() => parseModulePackages(content)).toThrow(
    new Error("The module package metadata is invalid."),
  );
});

it("loads no resources for an empty selection", async () => {
  using fetch = vi.spyOn(globalThis, "fetch");
  const importEntry = vi.fn();
  const addStylesheet = vi.fn();

  expect(await loadModulePackages([], { importEntry, addStylesheet })).toEqual([]);
  expect(importEntry).not.toHaveBeenCalled();
  expect(addStylesheet).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("waits for each stylesheet and entry in metadata order", async () => {
  const second = { ...jobs, stylesheet: "/module-packages/jobs/web/styles.css" };
  const packages = [fleet, second];
  const definitions = packages.map(({ id }) =>
    defineWebModule({ id, webSdkRange: "^0.1.4", parts: {} }),
  );
  const calls: string[] = [];

  const loaded = await loadModulePackages(packages, {
    async addStylesheet(url) {
      calls.push("start " + url);
      await Promise.resolve();
      calls.push(url);
    },
    async importEntry(url) {
      calls.push("start " + url);
      await Promise.resolve();
      calls.push(url);
      return { default: definitions[packages.findIndex(({ entry }) => entry === url)] };
    },
  });

  expect(calls).toEqual(
    [fleet.stylesheet, fleet.entry, second.stylesheet, second.entry].flatMap((url) => [
      "start " + url,
      url,
    ]),
  );
  expect(loaded).toEqual(definitions);
});

it.each([
  ["whose entry does not load", () => Promise.reject(new Error("Unexpected token"))],
  ["whose web module has another id", () => Promise.resolve({ default: webModule("acme.other") })],
  [
    "whose pages is a string",
    () => Promise.resolve({ default: { ...webModule(fleet.id), pages: "/fleet" } }),
  ],
  [
    "whose cache has no type policies",
    () => Promise.resolve({ default: { ...webModule(fleet.id), cache: {} } }),
  ],
])("leaves out a package %s and loads the next one", async (_, importFleet) => {
  const definition = webModule(jobs.id);

  const loaded = await loadModulePackages([fleet, jobs], {
    importEntry: (url) =>
      url === fleet.entry ? importFleet() : Promise.resolve({ default: definition }),
    addStylesheet: () => Promise.resolve(),
  });

  expect(loaded).toEqual([definition]);
});

it("leaves out a package whose stylesheet does not load", async () => {
  const definition = webModule(jobs.id);

  const loaded = await loadModulePackages([fleet, jobs], {
    importEntry: (url) =>
      Promise.resolve({ default: webModule(url === jobs.entry ? jobs.id : fleet.id) }),
    addStylesheet: () => Promise.reject(new Error("The module stylesheet did not load.")),
  });

  expect(loaded).toEqual([definition]);
});

function webModule(id: string) {
  return defineWebModule({ id, webSdkRange: "^0.1.4", parts: {} });
}
