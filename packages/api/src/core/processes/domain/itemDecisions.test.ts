import { expect, test } from "vitest";

import { overallOutcomeCode, parseItemDecisions } from "./index";

test.for([
  { codes: ["approved", "approved"], expected: "approved" },
  { codes: ["rejected", "rejected"], expected: "rejected" },
  { codes: ["approved", "rejected", "approved"], expected: "partly_approved" },
] as const)("decides $codes as $expected overall", ({ codes, expected }) => {
  expect(overallOutcomeCode(codes)).toBe(expected);
});

test("keeps each item's decision with its comment trimmed and a blank one as null", () => {
  const decisions = parseItemDecisions({
    positions: [1, 2, 3],
    decisions: [
      { position: 1, code: "approved", comment: " \t " },
      { position: 2, code: "approved" },
      { position: 3, code: "rejected", comment: "  No receipt \n" },
    ],
    requireRejectReason: true,
  });

  expect(decisions).toEqual([
    { position: 1, code: "approved", comment: null },
    { position: 2, code: "approved", comment: null },
    { position: 3, code: "rejected", comment: "No receipt" },
  ]);
});

test("accepts a reject without a reason when the request does not require one", () => {
  const decisions = parseItemDecisions({
    positions: [1],
    decisions: [{ position: 1, code: "rejected", comment: null }],
    requireRejectReason: false,
  });

  expect(decisions).toEqual([{ position: 1, code: "rejected", comment: null }]);
});

test.for([
  {
    name: "a missing item",
    decisions: [{ position: 1, code: "approved" }],
    message: "Decide every item.",
    code: "missing",
  },
  {
    name: "an item the task does not have",
    decisions: [
      { position: 1, code: "approved" },
      { position: 2, code: "approved" },
      { position: 3, code: "approved" },
    ],
    message: "This task has no such item.",
    code: "unknown",
  },
  {
    name: "an item decided twice",
    decisions: [
      { position: 1, code: "approved" },
      { position: 1, code: "rejected", comment: "No receipt" },
      { position: 2, code: "approved" },
    ],
    message: "Decide each item once.",
    code: "duplicate",
  },
  {
    name: "a decision other than Approve or Reject",
    decisions: [
      { position: 1, code: "approved" },
      { position: 2, code: "maybe" },
    ],
    message: "Choose Approve or Reject for every item.",
    code: "invalid",
  },
  {
    name: "a reject without a reason",
    decisions: [
      { position: 1, code: "approved" },
      { position: 2, code: "rejected", comment: " \n " },
    ],
    message: "Add a reason to reject an item.",
    code: "reason_required",
  },
  {
    name: "a comment beyond 2000 characters",
    decisions: [
      { position: 1, code: "approved", comment: "a".repeat(2001) },
      { position: 2, code: "approved" },
    ],
    message: "A comment has at most 2000 characters.",
    code: "too_long",
  },
])("refuses $name", ({ decisions, message, code }) => {
  expect(() =>
    parseItemDecisions({ positions: [1, 2], decisions, requireRejectReason: true }),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      message,
      fieldErrors: [{ field: "items", code }],
    }),
  );
});
