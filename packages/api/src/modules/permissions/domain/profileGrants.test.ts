import { expect, it } from "vitest";

import { hiddenStoredOperations, parseOperations } from "./profileGrants";

it("returns the submitted operations the catalog offers", () => {
  expect(parseOperations(["timeOff.MANAGE_SETTINGS"], CATALOG)).toEqual([
    "timeOff.MANAGE_SETTINGS",
  ]);
});

it.each(["RESET_WORKSPACE", "DEVELOP_MODULES", "gone.MANAGE_X"])(
  "refuses the operation %s, which the catalog does not offer",
  (operation) => {
    expect(() => parseOperations(["MANAGE_WORKSPACE", operation], CATALOG)).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "operations", code: "not_allowed" }],
      }),
    );
  },
);

it("keeps the stored operations the catalog no longer offers", () => {
  expect(
    hiddenStoredOperations(
      ["MANAGE_WORKSPACE", "gone.MANAGE_X", "timeOff.MANAGE_SETTINGS"],
      CATALOG,
    ),
  ).toEqual(["gone.MANAGE_X"]);
});

const CATALOG = [
  "MANAGE_WORKSPACE",
  "MANAGE_PERMISSIONS",
  "MANAGE_MODULE_OPTIONS",
  "employees.MANAGE_TERMS",
  "timeOff.MANAGE_SETTINGS",
];
