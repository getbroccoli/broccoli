import { expect, it } from "vitest";

import { numberText } from "./valueText";

it.for([
  { stored: "1650", shown: "1,650" },
  { stored: "0.123456789012345", shown: "0.123456789012345" },
  { stored: "0.30000000000000004", shown: "0.3" },
  { stored: "1234567890123456", shown: "1,234,567,890,123,456" },
])("shows a stored number of $stored as $shown", ({ stored, shown }) => {
  expect(numberText(stored)).toBe(shown);
});

it("shows text that is no number as it is", () => {
  expect(numberText("abc")).toBe("abc");
  expect(numberText("")).toBe("");
});
