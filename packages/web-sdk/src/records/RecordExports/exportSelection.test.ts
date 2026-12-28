import { expect, it } from "vitest";

import type { RecordExportFormat } from "./exportSelection";
import { exportSelectionOf } from "./exportSelection";

const bankFile: RecordExportFormat = {
  name: "expenses.bankFile",
  label: "Bank file",
  summary: "one payment per person",
  inputs: [{ name: "paymentDate", label: "Payment date", kind: "DATE" }],
  note: null,
  plain: false,
};
const choice = { includeExported: false, leaveOutRecordIds: ["claim-2"] };

it("waits until every question of the format is answered", () => {
  const answers = { invoiceDate: "2027-01-31" };

  expect(
    exportSelectionOf({ format: bankFile, records: { recordIds: ["claim-1"] }, answers, choice }),
  ).toBeNull();
});

it("sends only the answers the format asks for", () => {
  const answers = { paymentDate: "2027-01-29", invoiceDate: "2027-01-31" };

  expect(
    exportSelectionOf({ format: bankFile, records: { search: "travel" }, answers, choice }),
  ).toEqual({
    format: "expenses.bankFile",
    inputsJson: { paymentDate: "2027-01-29" },
    search: "travel",
    includeExported: false,
    leaveOutRecordIds: ["claim-2"],
  });
});
