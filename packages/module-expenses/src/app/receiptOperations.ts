import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { applyReceiptRead } from "./applyReceiptRead";
import type { ExpensesDependencies } from "./dependencies";
import type { ExpenseView } from "./expenseView";
import { prepareReceipt, syncReceipt, type SyncReceiptInput } from "./syncReceipt";

type ReceiptDeps = Pick<
  ExpensesDependencies,
  "transact" | "logger" | "records" | "companyCurrency" | "files" | "exchangeRates"
>;

/** Receipt scanning on the expense service: prepare, sync and apply. */
export function receiptOperations(
  dependencies: ReceiptDeps,
  readOne: (id: string) => Promise<ExpenseView>,
) {
  return {
    receiptReadingAvailable: (ctx: SecurityContext) =>
      dependencies.files.receiptReadingAvailable(ctx),
    async prepareReceipt(ctx: SecurityContext) {
      const created = await prepareReceipt(dependencies, ctx);
      return readOne(created.id);
    },
    syncReceipt: (ctx: SecurityContext, input: SyncReceiptInput) =>
      syncReceipt(dependencies, ctx, input, readOne),
    applyReceiptRead: (tx: Tx, event: Parameters<typeof applyReceiptRead>[2]) =>
      applyReceiptRead(dependencies, tx, event),
  };
}

export type { SyncReceiptInput };
