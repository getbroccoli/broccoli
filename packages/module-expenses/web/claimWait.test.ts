import { expect, it } from "vitest";

import { claimWait } from "./claimWait";

const CLAIM = {
  status: "SUBMITTED",
  approvalHolder: { since: "2026-12-18T09:12:00Z" },
  approvedAt: null,
  paidOn: null,
} as const;

it("names who holds a submitted claim's approval, and since when", () => {
  expect(claimWait(CLAIM, "Oliver Bennett")).toEqual({
    who: "Oliver Bennett",
    withWho: "With Oliver Bennett",
    when: "since Fri 18 Dec",
  });
});

it("says an approver when their name can't be read", () => {
  expect(claimWait(CLAIM, "")).toMatchObject({ who: "An approver", withWho: "With an approver" });
});

it("names nobody while the names load", () => {
  expect(claimWait(CLAIM, null)?.who).toBe("");
});

it("waits for Finance from the day an approved claim was approved", () => {
  const claim = {
    ...CLAIM,
    status: "TO_PAY",
    approvalHolder: null,
    approvedAt: "2026-12-16T10:00:00Z",
  };

  expect(claimWait(claim, "")).toEqual({
    who: "Finance",
    withWho: "With Finance",
    when: "since Wed 16 Dec",
  });
});

it("waits for nobody once paid", () => {
  const claim = { ...CLAIM, status: "PAID", approvalHolder: null, paidOn: "2026-12-19" };

  expect(claimWait(claim, "")).toEqual({ who: "Nobody", withWho: "", when: "paid Sat 19 Dec" });
});

it.each(["WITHDRAWN", "CLOSED"])("says nothing for a %s claim", (status) => {
  expect(claimWait({ ...CLAIM, status, approvalHolder: null }, "")).toBeNull();
});
