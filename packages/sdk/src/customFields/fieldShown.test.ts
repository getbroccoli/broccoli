import { expect, it } from "vitest";

import { isFieldShown } from "./fieldShown";

it("shows a field without a rule whatever the record holds", () => {
  expect(isFieldShown({}, {})).toBe(true);
});

it("shows a field while its controlling field holds one of the rule's values", () => {
  expect(isFieldShown(VISA_EXPIRY, { "custom.rightToWork": "visa" })).toBe(true);
});

it("hides a field while its controlling field holds another value", () => {
  expect(isFieldShown(VISA_EXPIRY, { "custom.rightToWork": "british" })).toBe(false);
});

it("hides a field while its controlling field is empty", () => {
  expect(isFieldShown(VISA_EXPIRY, { "custom.rightToWork": null })).toBe(false);
});

const VISA_EXPIRY = {
  name: "custom.visaExpiry",
  shownWhen: { field: "custom.rightToWork", values: ["visa"] },
};
