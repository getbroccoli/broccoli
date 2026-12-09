import { expect, it } from "vitest";

import { operationDescription, operationLabel, operationNameOf } from "./operationLabels";

const CATALOG = [
  // eslint-disable-next-line broccoli-modules/module-id -- the test names a module id to give its operation a label.
  { key: "timeOff.APPROVE", module: "timeOff", label: "Approve time off", description: null },
  { key: "MANAGE_PERMISSIONS", module: null, label: null, description: null },
];

it("names a catalog operation by its own label", () => {
  expect(operationNameOf("timeOff.APPROVE", CATALOG)).toBe("Approve time off");
});

it("names an unlabelled core operation in the catalog by its words", () => {
  expect(operationNameOf("MANAGE_PERMISSIONS", CATALOG)).toBe("Permissions");
});

it("calls Manage workspace Workspace settings", () => {
  expect(operationLabel({ key: "MANAGE_WORKSPACE", label: null })).toBe("Workspace settings");
});

it("says Manage permissions asks for confirmation because holders can give themselves anything", () => {
  expect(
    operationDescription({
      key: "MANAGE_PERMISSIONS",
      module: null,
      label: null,
      description: null,
    }),
  ).toBe(
    "Edit profiles and give them to people. Holders can give themselves anything, so this asks for confirmation.",
  );
});

it("names a core operation missing from the catalog by its words", () => {
  expect(operationNameOf("RESET_WORKSPACE", CATALOG)).toBe("Reset the workspace");
  expect(operationNameOf("DEVELOP_MODULES", CATALOG)).toBe("Develop modules");
});

it("names an unknown operation missing from the catalog by its key", () => {
  expect(operationNameOf("UNKNOWN_OPERATION", CATALOG)).toBe("UNKNOWN_OPERATION");
});
