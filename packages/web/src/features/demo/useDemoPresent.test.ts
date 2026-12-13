import { expect, it } from "vitest";

import { readsDemoData } from "./useDemoPresent";

it("reads no demo data for a viewer without MANAGE_WORKSPACE", () => {
  expect(readsDemoData("SELF_HOSTED", null, ["DEVELOP_MODULES"])).toBe(false);
});

it("reads the demo data for a viewer with MANAGE_WORKSPACE", () => {
  expect(readsDemoData("SELF_HOSTED", null, ["MANAGE_WORKSPACE"])).toBe(true);
});

it("reads no demo data in a sandbox's own server", () => {
  expect(readsDemoData("SANDBOX", null, ["MANAGE_WORKSPACE", "RESET_WORKSPACE"])).toBe(false);
});

it("reads no demo data while the self-hosted demo's owner still holds it", () => {
  expect(readsDemoData("SELF_HOSTED", "2026-12-20T00:00:00Z", ["MANAGE_WORKSPACE"])).toBe(false);
});
