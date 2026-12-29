import { csvTextOf } from "@getbroccoli/sdk/csv";
import { moneyAmountText } from "@getbroccoli/sdk/money";
import type { RecordExportContent } from "@getbroccoli/sdk/records";

import type { VatRate } from "../expenseLines";
import {
  type Bills,
  dayFirst,
  lineDetails,
  missingLedgerCodes,
  missingSupplierCodes,
  netMinor,
} from "./bills";
import { billNumber, type ClaimLine, personName } from "./exportClaim";

const VAT_RATE_NAMES: Record<VatRate, string> = {
  standard_20: "Standard",
  reduced_5: "Lower Rate",
  zero_rated: "Zero Rated",
  no_vat: "No VAT",
};

/** The biggest file Sage Accounting imports. */
const MAX_BYTES = 500_000;

/** Purchase invoices for Sage Accounting's import, one row per line. */
export function sageAccountingBills(
  bills: Bills,
  { vatRegistered }: { vatRegistered: boolean },
): RecordExportContent {
  const rows = bills.claims.flatMap((claim) =>
    claim.lines.map((line) => ({
      Type: "Invoice",
      "Supplier Reference": bills.supplierCodes.get(claim.person.id) ?? null,
      Date: dayFirst(claim.submittedOn, "-"),
      "Supplier Name": personName(claim.person),
      Reference: billNumber(claim.id),
      "Ledger Account": line.ledgerCode,
      Details: lineDetails(line),
      ...(vatRegistered && vatCells(line)),
      Total: moneyAmountText({ minor: line.amountMinor, currency: line.currency }),
      "Analysis Type 1": "",
      "Analysis Type 2": "",
      "Analysis Type 3": "",
    })),
  );
  // Its first header has to match exactly, so the file goes without the byte order mark.
  const text = csvTextOf([
    Object.keys(rows[0] ?? {}),
    ...rows.map((row) => Object.values(row).map((cell) => cell ?? "")),
  ]).slice(1);
  return {
    rows,
    file: { name: "sage-accounting.csv", text },
    problems: [
      ...missingSupplierCodes(bills),
      ...missingLedgerCodes(bills.claims),
      ...(Buffer.byteLength(text) > MAX_BYTES
        ? [
            {
              message:
                "Sage Accounting takes files of up to 0.5 MB, and this one is bigger. Choose fewer claims.",
              blocks: true,
            },
          ]
        : []),
    ],
  };
}

/** The columns Sage Accounting has only for a VAT registered company. */
function vatCells(line: ClaimLine) {
  return {
    Net: moneyAmountText({ minor: netMinor(line), currency: line.currency }),
    "VAT Rate": VAT_RATE_NAMES[line.vatRate],
    VAT: moneyAmountText({ minor: line.vatMinor, currency: line.currency }),
  };
}
