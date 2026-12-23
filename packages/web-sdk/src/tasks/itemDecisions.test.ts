import { expect, it } from "vitest";

import {
  approveUndecided,
  canSubmitItems,
  decidedCount,
  itemResults,
  itemStateOf,
  startDecision,
} from "./itemDecisions";

const items = [item(0), item(1), item(2)];
const reasonNeeded = { requireRejectReason: true, commentRequired: false };

it("starts with nothing decided", () => {
  const draft = startDecision(items, null);

  expect(decidedCount(items, draft, reasonNeeded)).toBe(0);
  expect(canSubmitItems(items, draft, reasonNeeded)).toBe(false);
});

it("keeps a saved draft's choices for the items it still has", () => {
  const saved = {
    choices: { 1: "rejected" as const, 9: "approved" as const },
    reasons: { 1: "No receipt", 9: "" },
    comment: "Thanks",
  };

  expect(startDecision(items, saved)).toEqual({
    choices: { 1: "rejected" },
    reasons: { 1: "No receipt" },
    comment: "Thanks",
  });
});

it("approves only the undecided items and keeps a rejection with its reason", () => {
  const draft = { choices: { 1: "rejected" as const }, reasons: { 1: "Personal" }, comment: "" };

  expect(approveUndecided(items, draft)).toEqual({
    choices: { 0: "approved", 1: "rejected", 2: "approved" },
    reasons: { 1: "Personal" },
    comment: "",
  });
});

it("submits only once every item is decided", () => {
  const twoDecided = {
    choices: { 0: "approved" as const, 1: "approved" as const },
    reasons: {},
    comment: "",
  };
  const allDecided = approveUndecided(items, twoDecided);

  expect(canSubmitItems(items, twoDecided, reasonNeeded)).toBe(false);
  expect(canSubmitItems(items, allDecided, reasonNeeded)).toBe(true);
});

it("does not count a rejection as decided until it has its required reason", () => {
  const draft = { choices: { 0: "rejected" as const }, reasons: { 0: " " }, comment: "" };

  expect(itemStateOf(items[0]!, draft, reasonNeeded)).toBe("REASON_NEEDED");
  expect(decidedCount(items, draft, reasonNeeded)).toBe(0);
  expect(itemStateOf(items[0]!, draft, { ...reasonNeeded, requireRejectReason: false })).toBe(
    "REJECTED",
  );
});

it("does not submit while an item can't be read", () => {
  const withUnreadable = [item(0), { ...item(1), readable: false }];
  const draft = approveUndecided(withUnreadable, startDecision(withUnreadable, null));

  expect(canSubmitItems(withUnreadable, draft, reasonNeeded)).toBe(false);
});

it("needs a comment to decide for someone else", () => {
  const draft = approveUndecided(items, startDecision(items, null));
  const forSomeoneElse = { requireRejectReason: false, commentRequired: true };

  expect(canSubmitItems(items, draft, forSomeoneElse)).toBe(false);
  expect(canSubmitItems(items, { ...draft, comment: "They are away" }, forSomeoneElse)).toBe(true);
});

it("sends each item's answer, with a reason only for a rejection", () => {
  const draft = {
    choices: { 0: "approved" as const, 1: "rejected" as const, 2: "approved" as const },
    reasons: { 0: "Typed before approving", 1: " Personal " },
    comment: " ",
  };

  expect(itemResults(items, draft)).toEqual({
    items: [
      { position: 0, code: "approved" },
      { position: 1, code: "rejected", comment: "Personal" },
      { position: 2, code: "approved" },
    ],
    comment: null,
  });
});

function item(position: number) {
  return { position, title: `Expense ${position}`, openPage: null };
}
