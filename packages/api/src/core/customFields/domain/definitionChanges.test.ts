import { expect, it } from "vitest";

import type { CustomField } from "./customField";
import { CustomFieldDefinitionsRefused, checkFieldsInUse } from "./definitionChanges";

it("refuses making a custom field inactive while a process uses it", () => {
  const declared = [{ ...warrantyEnd, active: false }];
  const moduleIds = [warrantyEnd.module];

  expect(() =>
    checkFieldsInUse({ declared, stored: [warrantyEnd], offered, uses, moduleIds }),
  ).toThrow(
    new CustomFieldDefinitionsRefused(
      "acme.example",
      warrantyEnd.id,
      "Module acme.example: custom field acme.example.warrantyEnd must stay active while process acme.example.renewal uses it.",
    ),
  );
});

it("refuses making a custom field sensitive while a process uses it", () => {
  const declared = [{ ...warrantyEnd, sensitive: true }];
  const moduleIds = [warrantyEnd.module];

  expect(() =>
    checkFieldsInUse({ declared, stored: [warrantyEnd], offered, uses, moduleIds }),
  ).toThrow(
    new CustomFieldDefinitionsRefused(
      "acme.example",
      warrantyEnd.id,
      "Module acme.example: custom field acme.example.warrantyEnd is sensitive, so process acme.example.renewal cannot use it.",
    ),
  );
});

it("accepts an active ordinary custom field a process uses", () => {
  expect(() =>
    checkFieldsInUse({
      declared: [warrantyEnd],
      stored: [warrantyEnd],
      offered,
      uses,
      moduleIds: [warrantyEnd.module],
    }),
  ).not.toThrow();
});

it("accepts a process using a stored custom field of a module left out of the start", () => {
  expect(() =>
    checkFieldsInUse({
      declared: [],
      stored: [warrantyEnd],
      offered,
      uses,
      moduleIds: ["employees"],
    }),
  ).not.toThrow();
});

const warrantyEnd: CustomField = {
  id: "acme.example.warrantyEnd",
  module: "acme.example",
  recordType: "employee",
  on: "Employee",
  type: "date",
  label: "Warranty end",
  position: 10,
  inList: false,
  sensitive: false,
  active: true,
  options: [],
};

const uses = [
  {
    processKey: "acme.example.renewal",
    recordTypes: ["employee"],
    dateFields: [],
    employeeFields: [],
    customFields: [warrantyEnd.id],
  },
];

const offered = () => ({ dateFields: [], employeeFields: [] });
