import type { SecurityContext } from "../security";

/** A saved UK account, as stored: a sort code of 6 digits and an account number of 8. */
export interface BankAccountDetails {
  /** The account holder's name, as the bank knows it. */
  accountName: string;
  sortCode: string;
  accountNumber: string;
  /** A building society's reference for the account, null when it needs none. */
  rollNumber: string | null;
}

/** @deprecated Use `BankAccountDetails`. */
export type BankAccountDigits = BankAccountDetails;

/**
 * People's saved UK bank details, as far as the caller may read them. A missing id is unreadable;
 * null means they may read it and none is saved.
 */
export interface BankAccounts {
  read(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, BankAccountDetails | null>>;
}
