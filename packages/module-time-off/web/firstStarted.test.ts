import { expect, test } from "vitest";

import { firstStarted } from "./firstStarted";

const nextYear = { name: "Annual leave", startsOn: "2027-01-01" };
const now = { name: "Study leave", startsOn: null };

test("a type that has started comes before one that starts later", () => {
  expect(firstStarted([nextYear, now])).toBe(now);
});

test("the first type to come when none has started", () => {
  expect(firstStarted([nextYear])).toBe(nextYear);
  expect(firstStarted([])).toBeUndefined();
});
