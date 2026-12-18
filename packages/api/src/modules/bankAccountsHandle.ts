import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";

import type { BankAccountService } from "./employees";

/** The digits a module may read, without the change history the employees module keeps. */
export function bankAccountsHandle(service: BankAccountService): BankAccounts {
  return {
    async read(ctx, employeeIds) {
      const details = await service.readBankDetails(ctx, employeeIds);
      return new Map(
        [...details].map(([id, { account }]) => [
          id,
          account ? { sortCode: account.sortCode, accountNumber: account.accountNumber } : null,
        ]),
      );
    },
  };
}
