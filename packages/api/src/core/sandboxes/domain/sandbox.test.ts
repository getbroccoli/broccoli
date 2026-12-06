import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { buildDigest, sandboxDatabaseName, slotOrigin, slotReadout } from "../domain";

it.each([
  ["http://localhost:8080", "http://localhost:8082"],
  ["https://hr.example.com", "https://hr.example.com:8082"],
  ["https://hr.example.com/team", "https://hr.example.com:8082"],
])("opens the agent slot of %s at %s", (live, slot) => {
  expect(slotOrigin(live, "AGENT")).toBe(slot);
});

it("names the sandbox database after its UUID", () => {
  expect(sandboxDatabaseName("a0023842-25ff-4ad0-b39c-f393a7ab378b")).toBe(
    "sbx_a002384225ff4ad0b39cf393a7ab378b",
  );
});

it("refuses a sandbox name in place of its UUID", () => {
  expect(() => sandboxDatabaseName("demo")).toThrow("Not a sandbox id");
});

it("hashes the canonical build regardless of property order", () => {
  const expected =
    "sha256:" + createHash("sha256").update('{"packages":[],"release":"1.0"}').digest("hex");
  expect(buildDigest({ release: "1.0", packages: [] })).toBe(expected);
  expect(buildDigest({ packages: [], release: "1.0" })).toBe(expected);
});

it.each([
  [false, true, null, "SLOT_NOT_SET_UP"],
  [true, true, null, "RUNNER_NOT_CONNECTED"],
  [true, true, 15_001, "RUNNER_NOT_CONNECTED"],
  [true, true, 15_000, "SLOT_BUSY"],
  [true, true, 14_999, "SLOT_BUSY"],
  [true, false, 14_999, "SLOT_FREE"],
] as const)("reports composed=%s busy=%s contact age %s as %s", (composed, busy, age, expected) => {
  const now = new Date("2026-01-15T10:00:00Z");
  const lastContactAt = age === null ? null : new Date(now.getTime() - age);
  expect(slotReadout({ composed, busy, lastContactAt, now })).toBe(expected);
});
