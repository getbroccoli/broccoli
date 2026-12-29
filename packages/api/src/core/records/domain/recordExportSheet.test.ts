import { expect, it } from "vitest";

import { recordExportCsvOf, recordExportSheetOf } from "./recordExportSheet";

it("counts the rows a column is missing on, leaving out cells empty on purpose", () => {
  const { emptyColumns } = recordExportSheetOf([
    { Account: "WHITJ", Department: "" },
    { Account: null, Department: "" },
  ]);

  expect(emptyColumns).toEqual([{ header: "Account", rowCount: 1 }]);
});

it("writes a missing value as an empty CSV cell", () => {
  const sheet = recordExportSheetOf([{ Account: null, Net: "70.00" }]);

  expect(recordExportCsvOf(sheet)).toBe("\uFEFFAccount,Net\r\n,70.00\r\n");
});

it("refuses a row whose headers come in another order", () => {
  expect(() =>
    recordExportSheetOf([
      { Account: "WHITJ", Net: "38.50" },
      { Net: "64.00", Account: "WHITJ" },
    ]),
  ).toThrow("Row 2");
});
