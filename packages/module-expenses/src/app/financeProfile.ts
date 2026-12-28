import type { ModuleProfile } from "@getbroccoli/sdk/security";

import { CLAIM } from "./claimRecordType";
import { EXPENSE } from "./expenseRecordType";
import { PAYROLL_NUMBER } from "./exports/personFields";

/** Who pays claims: every claim and claimed expense, and everyone's bank details and payroll number. */
export const FINANCE_PROFILE: ModuleProfile = {
  key: "expenses.FINANCE",
  label: "Finance",
  description: "Pays expense claims, undoes a payment and sends expenses back.",
  grants: [
    { key: `${CLAIM}.read.all`, object: CLAIM, actions: ["read"], scope: "all" },
    { key: `${CLAIM}.pay.all`, object: CLAIM, actions: ["update"], scope: "all" },
    { key: `${EXPENSE}.read.all`, object: EXPENSE, actions: ["read"], scope: "all" },
  ],
  coreGrants: [
    {
      key: "expenses.bank_account.read.all",
      object: "bank_account",
      actions: ["read"],
      scope: "all",
    },
    {
      key: "expenses.payroll_number.read.all",
      object: "employee",
      actions: ["read"],
      scope: "all",
      sensitiveFields: [PAYROLL_NUMBER],
    },
  ],
};
