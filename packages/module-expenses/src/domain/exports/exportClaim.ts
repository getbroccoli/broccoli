import type { VatRate } from "../expenseLines";

/** One line of a claim, in what it pays rather than what the receipt says. */
export interface ClaimLine {
  claimId: string;
  employeeId: string;
  /** Whether the expense is approved; one that still waits may yet be rejected. */
  approved: boolean;
  spendDate: string;
  merchant: string | null;
  description: string | null;
  kind: "receipt" | "mileage" | "per_diem";
  /** The category, or "Mileage" or "Per diem", which have none. */
  categoryName: string;
  /** The category's ledger code, or the one the settings hold for mileage and per diem. */
  ledgerCode: string | null;
  currency: string;
  amountMinor: bigint;
  /** The VAT inside `amountMinor`. */
  vatMinor: bigint;
  vatRate: VatRate;
  /** The part of `amountMinor` above HMRC's rates. */
  taxableMinor: bigint;
}

/** Where a claim stands, as stored. */
export type ExportClaimStatus = "submitted" | "withdrawn" | "to_pay" | "closed" | "paid";

/** A claim with its approved lines, as the export formats write it. */
export interface ExportClaim {
  id: string;
  title: string;
  status: ExportClaimStatus;
  currency: string;
  /** The day it was submitted, in London. */
  submittedOn: string;
  person: ExportPerson;
  lines: readonly ClaimLine[];
}

/** The person a claim pays. */
export interface ExportPerson {
  id: string;
  firstName: string;
  lastName: string;
}

/**
 * What accounts and banks know the claim by, such as "58C1D7AA": the end of its id, as claims made
 * close together share the start.
 */
export function billNumber(claimId: string): string {
  return claimId.slice(-8).toUpperCase();
}

/** The person's first and last name. */
export function personName({ firstName, lastName }: Omit<ExportPerson, "id">): string {
  return `${firstName} ${lastName}`;
}
