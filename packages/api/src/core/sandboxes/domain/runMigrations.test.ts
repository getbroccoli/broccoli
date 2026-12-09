import { expect, it } from "vitest";

import { guidanceOf } from "./runMigrations";

it("names the module package a start refused and how to see why", () => {
  const guidance = guidanceOf({
    releaseStep: "START_FAILED",
    refusedPackage: { moduleId: "broccoli.issues", reason: "SERVER_ENTRY_INVALID" },
  });

  expect(guidance).toBe(
    "The sandbox refused the module package broccoli.issues at start (SERVER_ENTRY_INVALID). Importing its server entry threw, or its default export is not a module definition: import the entry with Node to see the error. Fix the package, upload it again and start the sandbox with it.",
  );
});

it("gives no guidance for a start that failed without a known cause", () => {
  expect(guidanceOf({ releaseStep: "START_FAILED" })).toBeNull();
});
