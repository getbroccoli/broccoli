import { expect, it } from "vitest";

import { lockedReason } from "./lockedReason";

const OWN = { employeeId: "nina", access: { canUpdate: true } };

it.each(["NOT_CLAIMED", "REJECTED"] as const)("lets its employee change a %s expense", (status) => {
  expect(lockedReason({ ...OWN, status }, "nina")).toBeUndefined();
});

it.each([
  ["SUBMITTED", "nina", "It’s in a claim. Withdraw the claim to change it."],
  ["SUBMITTED", "fiona", "It’s in a claim, so it can’t change."],
  ["APPROVED", "nina", "It’s approved, so it can’t change."],
] as const)("says why a %s expense is locked to %s", (status, viewer, reason) => {
  expect(lockedReason({ ...OWN, status }, viewer)).toBe(reason);
});

it("says so when the reader may not change it", () => {
  const expense = { ...OWN, status: "REJECTED", access: { canUpdate: false } } as const;

  expect(lockedReason(expense, "fiona")).toBe("You can’t change this expense.");
});
