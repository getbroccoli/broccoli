import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { t } from "../i18n";

import { attachmentSyncs, runReceiptSyncs } from "./receiptSyncs";

type Sync = (call: { attachmentId: string; removed: boolean }) => Promise<unknown>;

/** Calls `syncReceipt` when the expense's files change. The first loaded list does not. */
export function useReceiptSync(expenseId: string, sync: Sync): void {
  const listed = useRecordAttachments("expenses.Expense", expenseId);
  const seen = useRef<readonly string[] | null>(null);
  const ids = listed.attachments.map(({ id }) => id).join("\0");
  useEffect(() => {
    if (listed.loading) return;
    const nextIds = ids.length === 0 ? [] : ids.split("\0");
    const next = attachmentSyncs(seen.current, nextIds);
    seen.current = next.seen;
    void runReceiptSyncs(next.calls, (call) =>
      sync(call).catch(() => {
        toast(t(call.removed ? "expenses.scanClearFailed" : "expenses.scanFailed"));
      }),
    );
  }, [listed.loading, ids, sync]);
}
