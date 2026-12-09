import { expect, it } from "vitest";

import type { CustomField } from "../domain";
import { settingsFieldAfter } from "./settingsFieldDefinition";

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
