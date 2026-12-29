import { expect, it } from "vitest";

import type { FieldDescription } from "@getbroccoli/sdk/records";

import { reviewImportRows } from "./recordImport";

it("refuses a choice nobody can pick any more", () => {
  const type: FieldDescription = {
    name: "type",
    label: "Type",
    kind: "choice",
    options: [{ id: "fax", label: "Fax", active: false }],
  };

  const [row] = reviewImportRows([["Fax"]], { type: 0 }, [type], "GBP");

  expect(row!.problems).toEqual([{ field: "type", code: "UNKNOWN_OPTION", text: "Fax" }]);
});
