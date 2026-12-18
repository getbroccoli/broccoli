import { expect, it } from "vitest";

import { customFieldDeclarationSchema } from "./customFieldDefinition";
import { isFieldShown } from "./fieldShown";

const VISA_EXPIRY = {
  name: "custom.visaExpiry",
  shownWhen: { field: "custom.rightToWork", values: ["visa"] },
};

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

const DECLARATION = {
  id: "acme.visaExpiry",
  on: "Employee",
  type: "date",
  label: "Visa expiry",
  position: 10,
} as const;

it("keeps a declared rule", () => {
  const rule = { field: "acme.rightToWork", values: ["visa"] };

  expect(customFieldDeclarationSchema.parse({ ...DECLARATION, shownWhen: rule }).shownWhen).toEqual(
    rule,
  );
});

it("refuses a rule without values", () => {
  const shownWhen = { field: "acme.rightToWork", values: [] };

  expect(customFieldDeclarationSchema.safeParse({ ...DECLARATION, shownWhen }).success).toBe(false);
});

it("refuses a rule on the field itself", () => {
  const shownWhen = { field: "acme.visaExpiry", values: ["visa"] };

  expect(customFieldDeclarationSchema.safeParse({ ...DECLARATION, shownWhen }).success).toBe(false);
});
