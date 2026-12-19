import type { FieldDescription } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import type { CustomField } from "./customField";
import { shownRuleErrors, withValidShownRules } from "./shownRules";

it("serves a rule naming a choice field of the record", () => {
  expect(withValidShownRules([RIGHT_TO_WORK, VISA_EXPIRY], () => []).fields).toEqual([
    RIGHT_TO_WORK,
    VISA_EXPIRY,
  ]);
});

it("ignores a rule naming a field the record no longer has, keeping the field", () => {
  const { fields, ignored } = withValidShownRules([VISA_EXPIRY], () => []);

  expect(fields.map(({ id, shownWhen }) => ({ id, shownWhen }))).toEqual([
    { id: "custom.visaExpiry", shownWhen: undefined },
  ]);
  expect(ignored).toEqual(["custom.visaExpiry"]);
});

it("ignores a rule naming a field with a rule of its own", () => {
  const passport = {
    ...VISA_EXPIRY,
    id: "custom.passport",
    shownWhen: { field: "custom.visaExpiry", values: ["x"] },
  };

  expect(withValidShownRules([RIGHT_TO_WORK, VISA_EXPIRY, passport], () => []).ignored).toEqual([
    "custom.passport",
  ]);
});

it("serves a rule naming a built-in link field", () => {
  const site: FieldDescription = { name: "site", label: "Site", kind: "link", to: "acme.Site" };
  const onSite = { ...VISA_EXPIRY, shownWhen: { field: "site", values: ["site-1"] } };

  expect(withValidShownRules([onSite], () => [site]).ignored).toEqual([]);
});

it("ignores a rule naming an option its choice does not offer", () => {
  const typo = { ...VISA_EXPIRY, shownWhen: { field: "custom.rightToWork", values: ["vissa"] } };

  expect(withValidShownRules([RIGHT_TO_WORK, typo], () => []).ignored).toEqual([
    "custom.visaExpiry",
  ]);
});

it("accepts a Settings rule naming a choice field and its options", () => {
  expect(shownRuleErrors(VISA_EXPIRY, EMPLOYEE)).toEqual([]);
});

it("refuses a Settings rule naming a field that is not a choice or link", () => {
  const rule = { field: "manager", values: ["e-1"] };

  expect(shownRuleErrors({ ...VISA_EXPIRY, shownWhen: rule }, EMPLOYEE)).toEqual([
    { field: "shownWhen", code: "invalid" },
  ]);
});

it("refuses a Settings rule naming a value the choice does not offer", () => {
  const rule = { field: "custom.rightToWork", values: ["visa", "settled"] };

  expect(shownRuleErrors({ ...VISA_EXPIRY, shownWhen: rule }, EMPLOYEE)).toEqual([
    { field: "shownWhen", code: "invalid" },
  ]);
});

it("refuses a rule on a field that decides when another field shows", () => {
  const rule = { field: "custom.visaExpiry", values: ["visa"] };

  expect(shownRuleErrors({ ...RIGHT_TO_WORK, shownWhen: rule }, EMPLOYEE)).toEqual([
    { field: "shownWhen", code: "in_use" },
  ]);
});

it("refuses a Settings rule naming a value twice", () => {
  const rule = { field: "custom.rightToWork", values: ["visa", "visa"] };

  expect(shownRuleErrors({ ...VISA_EXPIRY, shownWhen: rule }, EMPLOYEE)).toEqual([
    { field: "shownWhen", code: "invalid" },
  ]);
});

const RIGHT_TO_WORK: CustomField = {
  id: "custom.rightToWork",
  module: "custom",
  recordType: "employee",
  on: "Employee",
  type: "choice",
  label: "Right to work",
  position: 1,
  inList: false,
  sensitive: false,
  active: true,
  options: [
    { id: "british", label: "British", position: 1, active: true },
    { id: "visa", label: "Visa", position: 2, active: true },
  ],
};

const VISA_EXPIRY: CustomField = {
  ...RIGHT_TO_WORK,
  id: "custom.visaExpiry",
  type: "date",
  label: "Visa expiry",
  position: 2,
  options: [],
  shownWhen: { field: "custom.rightToWork", values: ["visa"] },
};

const MANAGER: FieldDescription = { name: "manager", label: "Manager", kind: "person" };

const EMPLOYEE = { fields: [RIGHT_TO_WORK, VISA_EXPIRY], builtInFields: [MANAGER] };
