import { expect, it } from "vitest";

import type { CustomField } from "../domain";
import type { CustomFieldRecord } from "./customFieldDefinitions";
import { settingsFieldAfter, settingsFieldDefinition } from "./settingsFieldDefinition";

it("stores a sensitive field when asked", () => {
  const field = settingsFieldDefinition(
    { recordType: "employee", type: "text", label: "Salary band", sensitive: true },
    people,
    [],
  );

  expect(field.sensitive).toBe(true);
});

it("changes sensitive when an update sends it", () => {
  expect(settingsFieldAfter(tShirtSize, { id: tShirtSize.id, sensitive: true }).sensitive).toBe(
    true,
  );
});

it("keeps sensitive when an update leaves it out", () => {
  const sensitive = { ...tShirtSize, sensitive: true };

  expect(settingsFieldAfter(sensitive, { id: tShirtSize.id, label: "Size" }).sensitive).toBe(true);
});

it("refuses an update naming an option id the field does not have", () => {
  expect(() =>
    settingsFieldAfter(tShirtSize, {
      id: tShirtSize.id,
      options: [
        { id: "s", label: "S" },
        { id: "xl", label: "XL" },
      ],
    }),
  ).toThrow(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "options", code: "invalid" }],
    }),
  );
});

it("refuses an update naming one option id twice", () => {
  expect(() =>
    settingsFieldAfter(tShirtSize, {
      id: tShirtSize.id,
      options: [
        { id: "s", label: "S" },
        { id: "s", label: "Small" },
      ],
    }),
  ).toThrow(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "options", code: "invalid" }],
    }),
  );
});

const tShirtSize: CustomField = {
  id: "custom.tShirtSize",
  module: "custom",
  recordType: "employee",
  on: "employee",
  type: "choice",
  label: "T-shirt size",
  position: 1,
  inList: false,
  sensitive: false,
  active: true,
  options: [{ id: "s", label: "S", position: 1, active: true }],
};

const people: CustomFieldRecord = {
  recordType: "employee",
  label: "People",
  module: "broccoli",
  hasList: true,
  permissionObject: "employee",
  builtInFields: [],
  fields: [],
};
