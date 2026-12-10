import { expect, it } from "vitest";

import { diffRows, diffSummary, isLongChange } from "./textDiff";

it("treats a Markdown change as long even when both values are short", () => {
  expect(isLongChange("Draft", "Ready", true)).toBe(true);
});

it.each([
  ["Draft\nReview", "Ready"],
  ["Draft", "Ready\nReview"],
])("treats a line break in either value as long (%j → %j)", (oldValue, newValue) => {
  expect(isLongChange(oldValue, newValue, false)).toBe(true);
});

it.each([
  ["old", "a".repeat(121), "Ready"],
  ["new", "Draft", "a".repeat(121)],
])("treats a %s value over 120 characters as long", (_side, oldValue, newValue) => {
  const long = isLongChange(oldValue, newValue, false);

  expect(long).toBe(true);
});

it("keeps single-line plain text up to 120 characters short", () => {
  const oldValue = "a".repeat(120);
  const newValue = "b".repeat(120);

  expect(isLongChange(oldValue, newValue, false)).toBe(false);
});

it.each([
  [null, "Ready"],
  ["Draft", null],
  [null, null],
])("treats missing values as empty when checking length (%j → %j)", (oldValue, newValue) => {
  expect(isLongChange(oldValue, newValue, false)).toBe(false);
});

it("counts a replacement of one line as one changed line", () => {
  const summary = diffSummary("Heading\nDraft", "Heading\nReady");

  expect(summary).toEqual({ kind: "changed", lines: 1 });
});

it("counts a line appended after unchanged text as one changed line", () => {
  const summary = diffSummary("Draft", "Draft\nReview");

  expect(summary).toEqual({ kind: "changed", lines: 1 });
});

it.each([
  ["Heading\nDraft", "Heading\nReady\nReview\nPublish"],
  ["Heading\nDraft\nReview\nPublish", "Heading\nReady"],
])("counts the larger number of added or removed lines (%j → %j)", (oldValue, newValue) => {
  const summary = diffSummary(oldValue, newValue);

  expect(summary).toEqual({ kind: "changed", lines: 3 });
});

it.each([null, ""])("counts lines added to an empty old value (%j)", (oldValue) => {
  const summary = diffSummary(oldValue, "Heading\nDetails");

  expect(summary).toEqual({ kind: "added", lines: 2 });
});

it.each([null, ""])("counts lines removed when the new value is empty (%j)", (newValue) => {
  const summary = diffSummary("Heading\nDetails", newValue);

  expect(summary).toEqual({ kind: "removed", lines: 2 });
});

it("orders rows by line with removed rows before added rows in each change", () => {
  const oldValue = "Heading\nDraft\nOutline\nDetails\nLater";
  const newValue = "Heading\nReady\nReview\nDetails\nNow";

  const rows = diffRows(oldValue, newValue);

  expect(rows).toEqual([
    { kind: "same", text: "Heading" },
    { kind: "removed", text: "Draft" },
    { kind: "removed", text: "Outline" },
    { kind: "added", text: "Ready" },
    { kind: "added", text: "Review" },
    { kind: "same", text: "Details" },
    { kind: "removed", text: "Later" },
    { kind: "added", text: "Now" },
  ]);
});

it("keeps the original line unchanged when a line is appended", () => {
  const rows = diffRows("Draft", "Draft\nReview");

  expect(rows).toEqual([
    { kind: "same", text: "Draft" },
    { kind: "added", text: "Review" },
  ]);
});

it("shows added rows when the old value is null", () => {
  const rows = diffRows(null, "Heading\nDetails");

  expect(rows).toEqual([
    { kind: "added", text: "Heading" },
    { kind: "added", text: "Details" },
  ]);
});

it("shows removed rows when the new value is null", () => {
  const rows = diffRows("Heading\nDetails", null);

  expect(rows).toEqual([
    { kind: "removed", text: "Heading" },
    { kind: "removed", text: "Details" },
  ]);
});

it("folds the middle of an unchanged run with two lines on each side", () => {
  const unchanged = "One\nTwo\nThree\nFour\nFive\nSix\nSeven";

  const rows = diffRows(`Draft\n${unchanged}\nLater`, `Ready\n${unchanged}\nNow`);

  expect(rows).toEqual([
    { kind: "removed", text: "Draft" },
    { kind: "added", text: "Ready" },
    { kind: "same", text: "One" },
    { kind: "same", text: "Two" },
    { kind: "folded", lines: ["Three", "Four", "Five"] },
    { kind: "same", text: "Six" },
    { kind: "same", text: "Seven" },
    { kind: "removed", text: "Later" },
    { kind: "added", text: "Now" },
  ]);
});

it.each([
  [1, ["One", "Two", "Three", "Four", "Five"]],
  [2, ["One", "Two", "Three", "Four", "Five", "Six"]],
])("shows every unchanged line when a fold would hide %i", (_hiddenLines, lines) => {
  const unchanged = lines.join("\n");

  const rows = diffRows(`Draft\n${unchanged}\nLater`, `Ready\n${unchanged}\nNow`);

  expect(rows).toEqual([
    { kind: "removed", text: "Draft" },
    { kind: "added", text: "Ready" },
    ...lines.map((text) => ({ kind: "same", text })),
    { kind: "removed", text: "Later" },
    { kind: "added", text: "Now" },
  ]);
});

it("folds an unchanged run at the start up to two lines before the change", () => {
  const unchanged = "One\nTwo\nThree\nFour\nFive";

  const rows = diffRows(`${unchanged}\nDraft`, `${unchanged}\nReady`);

  expect(rows).toEqual([
    { kind: "folded", lines: ["One", "Two", "Three"] },
    { kind: "same", text: "Four" },
    { kind: "same", text: "Five" },
    { kind: "removed", text: "Draft" },
    { kind: "added", text: "Ready" },
  ]);
});

it("folds an unchanged run at the end after two lines of context", () => {
  const unchanged = "One\nTwo\nThree\nFour\nFive";

  const rows = diffRows(`Draft\n${unchanged}`, `Ready\n${unchanged}`);

  expect(rows).toEqual([
    { kind: "removed", text: "Draft" },
    { kind: "added", text: "Ready" },
    { kind: "same", text: "One" },
    { kind: "same", text: "Two" },
    { kind: "folded", lines: ["Three", "Four", "Five"] },
  ]);
});

it("shows unchanged lines at the edges when folding would hide fewer than three", () => {
  const leading = "One\nTwo\nThree";
  const trailing = "Four\nFive\nSix\nSeven";

  const rows = diffRows(`${leading}\nDraft\n${trailing}`, `${leading}\nReady\n${trailing}`);

  expect(rows).toEqual([
    { kind: "same", text: "One" },
    { kind: "same", text: "Two" },
    { kind: "same", text: "Three" },
    { kind: "removed", text: "Draft" },
    { kind: "added", text: "Ready" },
    { kind: "same", text: "Four" },
    { kind: "same", text: "Five" },
    { kind: "same", text: "Six" },
    { kind: "same", text: "Seven" },
  ]);
});

it("folds identical text in one row when there are at least three lines", () => {
  const value = "One\nTwo\nThree";

  const rows = diffRows(value, value);

  expect(rows).toEqual([{ kind: "folded", lines: ["One", "Two", "Three"] }]);
});

it("shows both unchanged lines when identical text has two lines", () => {
  const value = "One\nTwo";

  const rows = diffRows(value, value);

  expect(rows).toEqual([
    { kind: "same", text: "One" },
    { kind: "same", text: "Two" },
  ]);
});
