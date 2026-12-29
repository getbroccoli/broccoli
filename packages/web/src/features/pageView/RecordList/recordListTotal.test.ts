import { expect, it } from "vitest";

import {
  asksTotalOf,
  listReadsAgain,
  resetPendingOf,
  totalRequestKeyOf,
  type HeldRecordListTotal,
  type ListReadState,
} from "./recordListTotal";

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

it("is not pending before any access reset", () => {
  expect(resetPendingOf(0, 0)).toBe(false);
});

it("is pending while a started access reset has not settled", () => {
  expect(resetPendingOf(1, 0)).toBe(true);
});

it("is not pending once the access reset settled", () => {
  expect(resetPendingOf(1, 1)).toBe(false);
});

it("is pending again when a later reset starts after an earlier one settled", () => {
  expect(resetPendingOf(2, 1)).toBe(true);
});

it("does not read again when nothing changed", () => {
  const state: ListReadState = { revision: 1, reset: 1, resetting: false };

  expect(listReadsAgain(state, { ...state })).toBe(false);
});

it("reads again when the live revision changes and no reset is underway", () => {
  const previous: ListReadState = { revision: 1, reset: 1, resetting: false };

  expect(listReadsAgain(previous, { revision: 2, reset: 1, resetting: false })).toBe(true);
});

it("waits when the live revision changes while an access reset is underway", () => {
  const previous: ListReadState = { revision: 1, reset: 1, resetting: false };

  expect(listReadsAgain(previous, { revision: 2, reset: 1, resetting: true })).toBe(false);
});

it("waits when an access reset starts", () => {
  const previous: ListReadState = { revision: 1, reset: 0, resetting: false };

  expect(listReadsAgain(previous, { revision: 1, reset: 1, resetting: true })).toBe(false);
});

it("reads again when the access reset settles", () => {
  const previous: ListReadState = { revision: 1, reset: 1, resetting: true };

  expect(listReadsAgain(previous, { revision: 1, reset: 1, resetting: false })).toBe(true);
});

it("reads again when an access reset starts and settles before the next render", () => {
  const previous: ListReadState = { revision: 1, reset: 1, resetting: false };

  expect(listReadsAgain(previous, { revision: 1, reset: 2, resetting: false })).toBe(true);
});
