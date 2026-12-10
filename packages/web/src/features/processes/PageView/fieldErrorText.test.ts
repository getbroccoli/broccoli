import { expect, it } from "vitest";

import { fieldErrorText } from "./fieldErrorText";

it.each([undefined, null, " ", []])("asks to fill in an empty field: %j", (value) => {
  expect(fieldErrorText("too_small", { choice: false, value })).toBe("Fill this in.");
});

it("asks to choose one for an empty choice even when the code is invalid_value", () => {
  expect(fieldErrorText("invalid_value", { choice: true, value: "" })).toBe("Choose one.");
});

it("asks to choose one of the options for an unknown choice", () => {
  expect(fieldErrorText("invalid_value", { choice: true, value: "lost" })).toBe(
    "Choose one of the options.",
  );
});

it("asks to check any other refused value", () => {
  expect(fieldErrorText("too_big", { choice: false, value: "x".repeat(101) })).toBe(
    "Check this value.",
  );
});
