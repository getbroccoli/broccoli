import { expect, it } from "vitest";

import { importProblemText } from "./importProblemText";

const labels = { status: "Status", points: "Points" };

it("names the field and the cell it could not read", () => {
  expect(importProblemText({ field: "status", code: "UNKNOWN_OPTION", text: "Lost" }, labels)).toBe(
    "No status “Lost”",
  );
  expect(importProblemText({ field: "points", code: "INVALID_NUMBER", text: "lots" }, labels)).toBe(
    "Points: “lots” isn’t a number",
  );
});

it("says a required field is empty", () => {
  expect(
    importProblemText({ field: "status", code: "REQUIRED_VALUE_MISSING", text: "" }, labels),
  ).toBe("Status is empty");
});

it("shows the record type's own refusal as it is", () => {
  expect(
    importProblemText(
      { field: null, code: "RECORD_REFUSED", text: "Another item has this reference." },
      labels,
    ),
  ).toBe("Another item has this reference.");
});
