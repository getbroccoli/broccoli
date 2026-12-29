import { moneyAmountText } from "@getbroccoli/sdk/money";
import type { RecordExportContent } from "@getbroccoli/sdk/records";

import { VAT_NAMES } from "../expenseLines";
import { type Bills, dayFirst, lineDetails, missingLedgerCodes, netMinor } from "./bills";
import { billNumber, personName } from "./exportClaim";

/** Bills for QuickBooks Online's import, one row per line; its supplier is the person's name. */
export function quickBooksBills({ claims }: Pick<Bills, "claims">): RecordExportContent {
  return {
    rows: claims.flatMap((claim) =>
      claim.lines.map((line) => ({
        "Bill no.": billNumber(claim.id),
        Supplier: personName(claim.person),
        "Bill Date": dayFirst(claim.submittedOn, "/"),
        "Due Date": dayFirst(claim.submittedOn, "/"),
        Account: line.ledgerCode,
        "Line Description": lineDetails(line),
        "Line Amount": moneyAmountText({ minor: netMinor(line), currency: line.currency }),
        "Line Tax Code": VAT_NAMES[line.vatRate],
        // Worked out again from the rate, a split or rounded line could come out a penny different.
        "Line Tax Amount": moneyAmountText({ minor: line.vatMinor, currency: line.currency }),
      })),
    ),
    problems: missingLedgerCodes(claims),
  };
}
