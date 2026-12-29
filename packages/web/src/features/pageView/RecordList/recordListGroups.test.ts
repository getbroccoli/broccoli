import { expect, it } from "vitest";

import { rowOf } from "./recordListGroups";

it("does not let a cell be edited when its value is hidden from the viewer", () => {
  const row = rowOf({
    node: {
      id: "asset-1",
      recordType: "acme.example.Asset",
      title: "Van 1",
      colour: null,
      valuesJson: { serialNumber: "S-1", grade: null },
      hiddenFields: ["grade"],
      access: { canUpdate: true, editableFields: ["serialNumber", "grade"] },
    },
  });

  expect(row.editableFields).toEqual(["serialNumber"]);
});
