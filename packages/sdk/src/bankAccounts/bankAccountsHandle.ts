import type { SecurityContext } from "../security";

/** The digits of a saved UK account, as stored: a sort code of 6 and an account number of 8. */
export interface BankAccountDigits {
  sortCode: string;
  accountNumber: string;
}

/**
 * People's saved UK bank details, as far as the caller may read them. A missing id is unreadable;
 * null means they may read it and none is saved.
 */
export interface BankAccounts {
  read(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, BankAccountDigits | null>>;
}
