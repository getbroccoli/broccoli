import { expect, it } from "vitest";

import { asksTotalOf, totalRequestKeyOf, type HeldRecordListTotal } from "./recordListTotal";

it("builds the same request key for identical inputs", () => {
  expect(totalRequestKeyOf("items", null, 1)).toBe(totalRequestKeyOf("items", null, 1));
});

it("changes the request key when the query changes", () => {
  expect(totalRequestKeyOf("items", null, 1)).not.toBe(totalRequestKeyOf("other", null, 1));
});

it("changes the request key when the cursor changes", () => {
  expect(totalRequestKeyOf("items", "cursor-1", 1)).not.toBe(totalRequestKeyOf("items", null, 1));
});

it("changes the request key when the revision changes", () => {
  expect(totalRequestKeyOf("items", null, 2)).not.toBe(totalRequestKeyOf("items", null, 1));
});

it("asks for a total when none is held", () => {
  expect(asksTotalOf(undefined, "team", 1)).toBe(true);
});

it("uses a held total for the same membership and revision", () => {
  const held: HeldRecordListTotal = { membership: "team", revision: 1, total: 12 };

  expect(asksTotalOf(held, "team", 1)).toBe(false);
});

it("uses a held empty total for the same membership and revision", () => {
  const held: HeldRecordListTotal = { membership: "team", revision: 1, total: null };

  expect(asksTotalOf(held, "team", 1)).toBe(false);
});

it("asks for a total when the membership changed", () => {
  const held: HeldRecordListTotal = { membership: "team", revision: 1, total: 12 };

  expect(asksTotalOf(held, "other", 1)).toBe(true);
});

it("asks for a total when the revision changed", () => {
  const held: HeldRecordListTotal = { membership: "team", revision: 1, total: 12 };

  expect(asksTotalOf(held, "team", 2)).toBe(true);
});
