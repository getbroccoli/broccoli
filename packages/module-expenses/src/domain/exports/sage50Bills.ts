import { moneyAmountText } from "@getbroccoli/sdk/money";
import type { RecordExportContent, RecordExportProblem } from "@getbroccoli/sdk/records";

import { VAT_NAMES, type VatRate } from "../expenseLines";
import {
  type Bills,
  dayFirst,
  lineDetails,
  missingLedgerCodes,
  missingSupplierCodes,
  netMinor,
} from "./bills";
import { billNumber } from "./exportClaim";
import { inSettings, missingValue } from "./exportProblems";

/** The tax code Sage 50 uses for each VAT rate, such as T1; null when nobody has set it. */
export type Sage50TaxCodes = Readonly<Record<VatRate, string | null>>;

/** Most characters Sage 50 keeps of an account reference or a nominal code. */
const MAX_CODE_LENGTH = 8;
const MAX_DETAILS_LENGTH = 60;

/** Purchase invoices for Sage 50's audit trail import, one row per line. */
export function sage50Bills(bills: Bills, taxCodes: Sage50TaxCodes): RecordExportContent {
  const rows = bills.claims.flatMap((claim) =>
    claim.lines.map((line) => ({
      "Transaction Type": "PI",
      Account: bills.supplierCodes.get(claim.person.id) ?? null,
      "Nominal Code": line.ledgerCode,
      Department: "",
      Date: dayFirst(claim.submittedOn, "/"),
      Reference: billNumber(claim.id),
      Details: lineDetails(line).slice(0, MAX_DETAILS_LENGTH),
      Net: moneyAmountText({ minor: netMinor(line), currency: line.currency }),
      "T/C": taxCodes[line.vatRate],
      Tax: moneyAmountText({ minor: line.vatMinor, currency: line.currency }),
      "Exchange Rate": "1",
    })),
  );
  const rates = bills.claims.flatMap(({ lines }) => lines.map(({ vatRate }) => vatRate));
  return {
    rows,
    problems: [
      ...missingSupplierCodes(bills),
      ...missingLedgerCodes(bills.claims),
      ...missingValue(
        rates.filter((rate) => taxCodes[rate] === null).map((rate) => VAT_NAMES[rate]),
        "Sage 50 tax code",
        inSettings("Expenses › Exports"),
      ),
      ...tooLong(rows.flatMap((row) => [row.Account, row["Nominal Code"]])),
    ],
  };
}

/** Codes Sage 50 would refuse, or cut into someone else's. */
function tooLong(codes: readonly (string | null)[]): RecordExportProblem[] {
  const long = new Set(codes.filter((code) => code !== null && code.length > MAX_CODE_LENGTH));
  return [...long].map((code) => ({
    message: `Sage 50 takes codes of up to ${MAX_CODE_LENGTH} characters, and “${code}” is longer. Shorten it, or download anyway.`,
    blocks: false,
  }));
}
