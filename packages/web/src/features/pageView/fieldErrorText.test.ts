import { expect, it } from "vitest";

import { fieldErrorText } from "./fieldErrorText";

it.each([undefined, null, " ", []])("asks to fill in an empty field: %j", (value) => {
  expect(fieldErrorText({ field: "status", code: "too_small" }, { choice: false, value })).toBe(
    "Fill this in.",
  );
});

it("asks to choose one for an empty choice even when the code is invalid_value", () => {
  expect(
    fieldErrorText({ field: "status", code: "invalid_value" }, { choice: true, value: "" }),
  ).toBe("Choose one.");
});

it("asks to choose one of the options for an unknown choice", () => {
  expect(
    fieldErrorText({ field: "status", code: "invalid_value" }, { choice: true, value: "lost" }),
  ).toBe("Choose one of the options.");
});

it("says a refused text is too long", () => {
  expect(
    fieldErrorText(
      { field: "status", code: "too_long" },
      { choice: false, value: "x".repeat(1001) },
    ),
  ).toBe("This is too long. Shorten it.");
});

it("asks to check any other refused value", () => {
  expect(
    fieldErrorText({ field: "status", code: "too_big" }, { choice: false, value: "x".repeat(101) }),
  ).toBe("Check this value.");
});

it("shows the action's own message when it gives one", () => {
  const error = { field: "reference", code: "taken", message: "Another item has this reference." };
  expect(fieldErrorText(error, { choice: false, value: "C-4" })).toBe(
    "Another item has this reference.",
  );
});

it("a blank message falls back to the text by code", () => {
  const error = { field: "status", code: "invalid_value", message: "   " };
  expect(fieldErrorText(error, { choice: true, value: "lost" })).toBe("Choose one of the options.");
});
