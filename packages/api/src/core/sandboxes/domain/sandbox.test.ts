import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import {
  buildDigest,
  keepSandboxCookies,
  sandboxCookiePrefix,
  sandboxDatabaseName,
  setsSandboxCookie,
  slotOrigin,
  slotReadout,
  slotUrl,
} from "../domain";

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
  ["https://hr.example.com", "https://hr.example.com:8081"],
  ["http://hr.example.com:8080", "http://hr.example.com:8081"],
])("opens the people slot of %s at %s", (live, expected) => {
  expect(slotOrigin(live, "PEOPLE")).toBe(expected);
});

it.each([
  ["AGENT", "https://hr.example.com:8082"],
  ["PEOPLE", "https://hr.example.com:8081"],
] as const)("uses the %s slot's own override or default", (slot, expected) => {
  const liveOrigin = "https://hr.example.com";
  const override = "https://sandbox.example.com";
  expect(slotUrl(slot, { liveOrigin, overrides: {} })).toBe(expected);
  expect(slotUrl(slot, { liveOrigin, overrides: { [slot]: override } })).toBe(override);
});

it.each([
  ["AGENT", "https://hr.example.com:8082"],
  ["PEOPLE", "https://hr.example.com:8081"],
] as const)("refuses live's address for the %s slot", (slot, liveOrigin) => {
  for (const overrides of [{}, { [slot]: liveOrigin + "/" }])
    expect(() => slotUrl(slot, { liveOrigin, overrides })).toThrow(
      expect.objectContaining({
        code: "UNAVAILABLE",
        message: `The ${slot.toLowerCase()} slot can't use live's address.`,
      }),
    );
});

it.each([
  [
    "PEOPLE",
    { PEOPLE: "https://hr.example.com:8082" },
    "The people slot can't use the agent slot's address.",
  ],
  [
    "AGENT",
    { PEOPLE: "https://sbx.example.com", AGENT: "https://sbx.example.com" },
    "The agent slot can't use the people slot's address.",
  ],
] as const)("refuses the other slot's address for the %s slot", (slot, overrides, message) => {
  expect(() => slotUrl(slot, { liveOrigin: "https://hr.example.com", overrides })).toThrow(
    expect.objectContaining({ name: "ApplicationError", code: "UNAVAILABLE", message }),
  );
});

it("requires an HTTPS people slot address when live uses HTTPS", () => {
  const overrides = { PEOPLE: "http://people.example.com" };
  expect(() => slotUrl("PEOPLE", { liveOrigin: "https://hr.example.com", overrides })).toThrow(
    expect.objectContaining({
      name: "ApplicationError",
      code: "UNAVAILABLE",
      message: "The people slot needs an https address, as live has.",
    }),
  );
});

it("accepts an HTTP people slot address when live uses HTTP", () => {
  const overrides = { PEOPLE: "http://people.example.com" };
  expect(slotUrl("PEOPLE", { liveOrigin: "http://hr.example.com", overrides })).toBe(
    overrides.PEOPLE,
  );
});

it.each([
  ["AGENT", "broccoli-sandbox", "broccoli-people-sandbox"],
  ["PEOPLE", "broccoli-people-sandbox", "broccoli-sandbox"],
] as const)("keeps only the %s slot's own cookies", (slot, prefix, other) => {
  const own = [prefix + ".a=1", "__Secure-" + prefix + ".b=2"];
  const foreign = [
    other + ".a",
    "__Secure-" + other + ".b",
    "better-auth.a",
    "__Secure-better-auth.b",
    "__Host-" + prefix + ".a",
    prefix + "x.a",
    "x" + prefix + ".a",
    prefix,
  ].map((name) => name + "=3");
  expect(sandboxCookiePrefix(slot)).toBe(prefix);
  expect(keepSandboxCookies([...foreign, ...own].join("; "), slot)).toBe(own.join("; "));
  expect(keepSandboxCookies(foreign.join("; "), slot)).toBeUndefined();
  for (const pair of own) expect(setsSandboxCookie(pair + "; Path=/", slot)).toBe(true);
  for (const pair of foreign) expect(setsSandboxCookie(pair + "; Path=/", slot)).toBe(false);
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
