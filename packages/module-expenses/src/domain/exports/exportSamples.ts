import type { ClaimLine, ExportClaim } from "./exportClaim";

/** Oliver Bennett's approved claim of one team lunch, £38.50 and £7.70 VAT, with these changes. */
export function sampleClaim(changes: Partial<ExportClaim> = {}): ExportClaim {
  return {
    id: "0193d3a0-0000-7000-8000-00007f3a21c9",
    title: "Client visit",
    status: "to_pay",
    currency: "GBP",
    submittedOn: "2026-12-18",
    person: OLIVER,
    lines: [sampleLine()],
    ...changes,
  };
}

/** A team lunch of £46.20, VAT included, with these changes. */
export function sampleLine(changes: Partial<ClaimLine> = {}): ClaimLine {
  return {
    claimId: "0193d3a0-0000-7000-8000-00007f3a21c9",
    employeeId: OLIVER.id,
    approved: true,
    spendDate: "2026-12-10",
    merchant: "Pret",
    description: "Team lunch",
    kind: "receipt",
    categoryName: "Meals",
    ledgerCode: "7406",
    currency: "GBP",
    amountMinor: 4620n,
    vatMinor: 770n,
    vatRate: "standard_20",
    taxableMinor: 0n,
    ...changes,
  };
}

export const OLIVER = { id: "oliver", firstName: "Oliver", lastName: "Bennett" };
export const PRIYA = { id: "priya", firstName: "Priya", lastName: "Shah" };
