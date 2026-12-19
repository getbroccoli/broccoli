import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useRef } from "react";
import { toast } from "sonner";

import {
  DeleteExpenseDocument,
  ExpenseFormDocument,
  MyExpensesDocument,
  PrepareReceiptDocument,
  SyncReceiptDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";
import { postReceiptAttachment } from "../receiptUpload";

/** New expense. Scanning on offers a receipt drop; off, the hand form and miles stay as buttons. */
export function NewExpenseMenu() {
  const { data } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  if (!data?.expenseReceiptReading) return <HandActions />;
  return <ScanMenu />;
}

function HandActions() {
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        nativeButton={false}
        render={<Link to="/expenses/mileage/new" />}
      >
        {t("expenses.enterMiles")}
      </Button>
      <Button size="sm" nativeButton={false} render={<Link to="/expenses/new" />}>
        <Plus aria-hidden />
        {t("expenses.new")}
      </Button>
    </>
  );
}

function ScanMenu() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [prepare] = usePayloadMutation(PrepareReceiptDocument, { refetch: [MyExpensesDocument] });
  const [sync] = usePayloadMutation(SyncReceiptDocument, { refetch: [MyExpensesDocument] });
  const [remove] = usePayloadMutation(DeleteExpenseDocument, { refetch: [MyExpensesDocument] });

  const scan = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    const opened: string[] = [];
    let failed = false;
    for (const file of files) {
      const expenseId = await scanFile(file, prepare, sync, remove);
      if (expenseId) opened.push(expenseId);
      else failed = true;
    }
    if (failed) toast(t("expenses.scanFailed"));
    const only = opened.length === 1 && files.length === 1 ? opened[0] : undefined;
    if (only) void navigate({ to: "/expenses/$expenseId", params: { expenseId: only } });
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        aria-label={t("expenses.scanReceipts")}
        onChange={(event) => {
          void scan(event.target.files);
          event.target.value = "";
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" />}>
          <Plus aria-hidden />
          {t("expenses.new")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("expenses.newExpense")}</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => input.current?.click()}
              className="flex flex-col items-start gap-0.5"
            >
              <span>{t("expenses.scanReceipts")}</span>
              <span className="text-xs text-muted-foreground">
                {t("expenses.scanReceiptsHint")}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void navigate({ to: "/expenses/new" })}>
              {t("expenses.enterByHand")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("expenses.newDistance")}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => void navigate({ to: "/expenses/mileage/new" })}>
              {t("expenses.enterMiles")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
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
  const attachmentId = await postReceiptAttachment(file, expenseId);
  if (!attachmentId) {
    await remove({ variables: { input: { id: expenseId } } }).catch(() => undefined);
    return null;
  }
  const synced = await sync({
    variables: { input: { expenseId, attachmentId, removed: false } },
  }).catch(async () => {
    await remove({ variables: { input: { id: expenseId } } }).catch(() => undefined);
    return null;
  });
  return synced ? expenseId : null;
}
