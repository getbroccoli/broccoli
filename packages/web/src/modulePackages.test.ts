import { defineWebModule } from "@getbroccoli/web-sdk/module";
import { createElement, forwardRef } from "react";
import { expect, it, onTestFinished, vi } from "vitest";

import { loadModulePackages, parseModulePackages } from "./modulePackages";

const fleet = {
  id: "acme.fleet",
  version: "2.0.0",
  entry: "/module-packages/fleet/web/index.js",
  stylesheet: "/module-packages/fleet/web/styles.css",
};
const jobs = { id: "acme.jobs", version: "1.0.0", entry: "/module-packages/jobs/web/index.js" };
const emptyCache = { possibleTypes: {}, typePolicies: {}, connectionTypes: [] };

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

it("loads packages together and keeps their order", async () => {
  const first = Promise.withResolvers<unknown>();
  const definitions = [webModule(fleet.id), webModule(jobs.id)];

  const loading = loadModulePackages([fleet, jobs], {
    addStylesheet: () => Promise.resolve(),
    importEntry(url) {
      if (url === fleet.entry) return first.promise;
      // Only the second package lets the first one finish.
      first.resolve({ default: definitions[0] });
      return Promise.resolve({ default: definitions[1] });
    },
  });

  expect(await loading).toEqual(definitions);
});

it("imports an entry only once its stylesheet has loaded", async () => {
  const stylesheet = Promise.withResolvers<void>();
  const importEntry = vi.fn(() => Promise.resolve({ default: webModule(fleet.id) }));

  const loading = loadModulePackages([fleet], {
    addStylesheet: () => stylesheet.promise,
    importEntry,
  });
  expect(importEntry).not.toHaveBeenCalled();
  stylesheet.resolve();
  await loading;

  expect(importEntry).toHaveBeenCalledOnce();
});

it.each([
  ["whose entry does not load", () => Promise.reject(new Error("Unexpected token"))],
  ["whose web module has another id", entryWith({ id: "acme.other" })],
  ["whose pages is a string", entryWith({ pages: "/fleet" })],
  ["whose app menu has an empty item", entryWith({ parts: { appMenu: [null] } })],
  [
    "whose app menu has a rendered icon",
    entryWith({
      parts: { appMenu: [{ to: "/fleet", label: "Fleet", icon: createElement("svg") }] },
    }),
  ],
  ["whose setup part has no page", entryWith({ parts: { setup: {} } })],
  ["whose cache has no type policies", entryWith({ cache: {} })],
  [
    "with an empty type policy",
    entryWith({ cache: { ...emptyCache, typePolicies: { AcmeMutations: null } } }),
  ],
  [
    "with a possible type that is no GraphQL name",
    entryWith({ cache: { ...emptyCache, possibleTypes: { AcmeNode: ["("] } } }),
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
      Promise.resolve({ default: url === jobs.entry ? definition : webModule(fleet.id) }),
    addStylesheet: () => Promise.reject(new Error("The module stylesheet did not load.")),
  });

  expect(loaded).toEqual([definition]);
});

it("leaves out a package that never finishes loading", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const definition = webModule(jobs.id);
  const loading = loadModulePackages([fleet, jobs], {
    importEntry: (url) =>
      url === fleet.entry ? new Promise(() => {}) : Promise.resolve({ default: definition }),
    addStylesheet: () => Promise.resolve(),
  });

  await vi.advanceTimersByTimeAsync(30_000);

  expect(await loading).toEqual([definition]);
});

/** The fleet package's entry with one fault. */
function entryWith(fault: Record<string, unknown>) {
  return () => Promise.resolve({ default: { ...webModule(fleet.id), ...fault } });
}

function webModule(id: string) {
  return defineWebModule({
    id,
    webSdkRange: "^0.1.4",
    parts: {
      appMenu: [{ to: "/time-off", label: id, icon: forwardRef(() => null) }],
      setup: {
        page: { id, title: id, path: "/setup/time-off" },
        finishInput: () => ({}),
        forget: () => {},
      },
    },
  });
}
