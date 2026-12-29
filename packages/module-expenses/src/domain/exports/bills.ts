import type { RecordExportProblem } from "@getbroccoli/sdk/records";

import { type ClaimLine, type ExportClaim, personName } from "./exportClaim";
import { inSettings, missingValue, onTheirPeoplePage } from "./exportProblems";

/** Claims as bills an accounting app imports, one per claim, all in one currency. */
export interface Bills {
  claims: readonly ExportClaim[];
  /** The supplier code each person has in the accounts, by employee id; missing when unset. */
  supplierCodes: ReadonlyMap<string, string>;
}

/** What the line cost without VAT. */
export function netMinor({ amountMinor, vatMinor }: ClaimLine): bigint {
  return amountMinor - vatMinor;
}

/** What the line is for, on one line of text. */
export function lineDetails({ description, merchant, categoryName }: ClaimLine): string {
  return (description ?? merchant ?? categoryName).replace(/\s+/g, " ").trim();
}

/** A day such as 18/12/2026, with the separator the app reads. */
export function dayFirst(date: string, separator: "/" | "-" | ""): string {
  return date.split("-").toReversed().join(separator);
}

/** The categories, mileage and per diem without a ledger code, by the settings page that holds it. */
export function missingLedgerCodes(claims: readonly ExportClaim[]): RecordExportProblem[] {
  const missing = claims
    .flatMap(({ lines }) => lines)
    .filter(({ ledgerCode }) => ledgerCode === null);
  const { categories = [], exports = [] } = Object.groupBy(missing, ({ kind }) =>
    kind === "receipt" ? "categories" : "exports",
  );
  return [
    ...missingValue(namesOf(categories), "ledger code", inSettings("Expenses › Categories")),
    ...missingValue(namesOf(exports), "ledger code", inSettings("Expenses › Exports")),
  ];
}

/** The people without a supplier code. */
export function missingSupplierCodes({ claims, supplierCodes }: Bills): RecordExportProblem[] {
  const names = claims
    .filter(({ person }) => !supplierCodes.has(person.id))
    .map(({ person }) => personName(person));
  return missingValue(names, "supplier code", onTheirPeoplePage);
}

function namesOf(lines: readonly ClaimLine[]): string[] {
  return lines.map(({ categoryName }) => categoryName);
}
