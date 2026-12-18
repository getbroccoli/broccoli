import { eq } from "drizzle-orm";
import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import type { BankAccount } from "../domain";
import { bankAccounts } from "./bankAccountsTable";

/** One person's stored bank details, with when and by whom they last changed. */
export interface StoredBankAccount extends BankAccount {
  employeeId: string;
  changedAt: Date;
  changedByEmployeeId: string | null;
}

/** People's bank details stored in Postgres, through the pool or inside a transaction. */
export interface BankAccountRepository {
  /** The bank details of the people among these ids who have them, by employee id. */
  findByEmployeeIds(employeeIds: readonly string[]): Promise<Map<string, StoredBankAccount>>;
  /** Saves the person's bank details, replacing any they had. */
  upsert(row: StoredBankAccount): Promise<void>;
  /** Removes the person's bank details; false when they had none. */
  delete(employeeId: string): Promise<boolean>;
}

export function bankAccountRepository(db: Orm | Tx): BankAccountRepository {
  const orm = () => ormOf(db);
  return {
    findByEmployeeIds: async (employeeIds) => {
      if (employeeIds.length === 0) return new Map();
      const rows = await orm()
        .select()
        .from(bankAccounts)
        .where(anyOf(bankAccounts.employeeId, employeeIds));
      return new Map(rows.map((row) => [row.employeeId, row]));
    },
    upsert: async (row) => {
      await orm()
        .insert(bankAccounts)
        .values(row)
        .onConflictDoUpdate({ target: bankAccounts.employeeId, set: row });
    },
    delete: async (employeeId) => {
      const deleted = await orm()
        .delete(bankAccounts)
        .where(eq(bankAccounts.employeeId, employeeId))
        .returning({ employeeId: bankAccounts.employeeId });
      return deleted.length > 0;
    },
  };
}
