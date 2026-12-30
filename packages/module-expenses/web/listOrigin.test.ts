import { describe, expect, it } from "vitest";

import { fallbackList, originOf } from "./listOrigin";

describe("originOf", () => {
  it("names the list a page was opened from", () => {
    expect(originOf({ expensesList: "everyones-claims" })).toEqual({
      expensesList: "everyones-claims",
    });
  });

  it("names the claim an expense was opened from", () => {
    const claim = { id: "claim-1", title: "March travel" };

    expect(originOf({ expensesClaim: claim })).toEqual({ expensesClaim: claim });
  });

  it.each([undefined, {}, { expensesList: "someone-elses" }, { expensesClaim: { id: 1 } }])(
    "is unknown for a page opened from anywhere else: %j",
    (state) => {
      expect(originOf(state)).toBeNull();
    },
  );
});

describe("fallbackList", () => {
  it.each([
    { kind: "expenses", own: true, canPay: true, list: "expenses" },
    { kind: "claims", own: true, canPay: true, list: "claims" },
    { kind: "expenses", own: false, canPay: true, list: "everyones-expenses" },
    { kind: "claims", own: false, canPay: true, list: "everyones-claims" },
    { kind: "claims", own: false, canPay: false, list: "claims" },
  ] as const)("opens $list for $kind, own: $own, can pay: $canPay", ({ list, ...record }) => {
    expect(fallbackList(record)).toBe(list);
  });
});
