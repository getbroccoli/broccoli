import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { sendAttachment } from "@getbroccoli/web-sdk/records";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { Car, ForkKnife, Plus, Receipt } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import {
  DeleteExpenseDocument,
  ExpenseFormDocument,
  PrepareReceiptDocument,
  SyncReceiptDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";
import { receiptRefusal, toastRefusedReceipts } from "../receiptUpload";

import { MileageDialog } from "./MileageDialog";
import { PerDiemDialog } from "./PerDiemDialog";
import { ReceiptDialog } from "./ReceiptDialog";
import { useListRefresh } from "./useListRefresh";

/** New expense: a receipt, a mileage journey or a per diem trip, each in its dialog. */
export function NewExpenseMenu() {
  const [opened, setOpened] = useState<"receipt" | "mileage" | "per_diem" | null>(null);
  const listRefresh = useListRefresh();
  const [prepare] = usePayloadMutation(PrepareReceiptDocument, listRefresh);
  const [sync] = usePayloadMutation(SyncReceiptDocument, listRefresh);
  const [remove] = usePayloadMutation(DeleteExpenseDocument, listRefresh);
  const close = () => setOpened(null);

  const { data: form } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const reads = form?.expenseReceiptReading === true;

  const scan = async (dropped: readonly File[]) => {
    const files = dropped.filter((file) => receiptRefusal(file) === null);
    const drafts: string[] = [];
    for (const file of files) {
      const expenseId = await scanFile(file, prepare, sync, remove);
      if (expenseId) drafts.push(expenseId);
    }
    if (drafts.length < files.length) toast(t("expenses.scanFailed"));
    if (files.length > 1 && drafts.length > 0) {
      toast(
        drafts.length === 1
          ? t(reads ? "expenses.receiptDrafted" : "expenses.receiptDraftedUnread")
          : t(reads ? "expenses.receiptsDrafted" : "expenses.receiptsDraftedUnread", {
              count: String(drafts.length),
            }),
      );
    }
    // Last, so no other message covers it.
    toastRefusedReceipts(dropped);
    return drafts;
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" className="min-h-11 md:min-h-0" />}>
          <Plus aria-hidden />
          {t("expenses.new")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <MenuChoice
            icon={<Receipt aria-hidden />}
            label={t("expenses.newReceipt")}
            hint={t(reads ? "expenses.newReceiptHint" : "expenses.newReceiptHintUnread")}
            onClick={() => setOpened("receipt")}
          />
          <MenuChoice
            icon={<Car aria-hidden />}
            label={t("expenses.newMileage")}
            hint={t("expenses.newMileageHint")}
            onClick={() => setOpened("mileage")}
          />
          <MenuChoice
            icon={<ForkKnife aria-hidden />}
            label={t("expenses.newPerDiem")}
            hint={t("expenses.newPerDiemHint")}
            onClick={() => setOpened("per_diem")}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {opened === "receipt" && <ReceiptDialog scan={scan} onClose={close} />}
      {opened === "mileage" && <MileageDialog onClose={close} />}
      {opened === "per_diem" && <PerDiemDialog onClose={close} />}
    </>
  );
}

function MenuChoice({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <DropdownMenuItem onClick={onClick} className="items-start gap-2.5">
      <span className="pt-0.5 text-muted-foreground">{icon}</span>
      <span className="flex flex-col gap-0.5">
        <span>{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </DropdownMenuItem>
  );
}

async function scanFile(
  file: File,
  prepare: () => Promise<{ expense: { id: string } | null }>,
  sync: (options: {
    variables: { input: { expenseId: string; attachmentId: string; removed: boolean } };
  }) => Promise<unknown>,
  remove: (options: { variables: { input: { id: string } } }) => Promise<unknown>,
): Promise<string | null> {
  const prepared = await prepare().catch(() => null);
  const expenseId = prepared?.expense?.id;
  if (!expenseId) return null;
  const stored = await sendAttachment(file, "expenses.Expense", expenseId).result;
  if (typeof stored === "string") {
    await remove({ variables: { input: { id: expenseId } } }).catch(() => undefined);
    return null;
  }
  const synced = await sync({
    variables: { input: { expenseId, attachmentId: stored.id, removed: false } },
  }).catch(async () => {
    await remove({ variables: { input: { id: expenseId } } }).catch(() => undefined);
    return null;
  });
  return synced ? expenseId : null;
}
