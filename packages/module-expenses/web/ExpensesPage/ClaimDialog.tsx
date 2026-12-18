import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  ClaimExpensesDocument,
  ExpenseDocument,
  MyExpenseClaimsDocument,
  MyExpensesDocument,
} from "../__generated__/graphql";
import type { Money } from "../expenseText";
import { t } from "../i18n";

type Props = {
  expenseIds: string[];
  total: Money;
  onClose: () => void;
  /** After the claim went in, before My claims opens. */
  onClaimed?: () => void;
};

/** Claims the picked expenses as one claim with an optional title, then opens My claims. */
export function ClaimDialog({ expenseIds, total, onClose, onClaimed }: Props) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [claim, { loading, error, payloadError }] = usePayloadMutation(ClaimExpensesDocument, {
    refetch: [MyExpensesDocument, MyExpenseClaimsDocument, ExpenseDocument],
  });
  const failure = payloadError?.message ?? error?.message;
  const count = expenseIds.length;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await claim({ variables: { input: { expenseIds, title: title.trim() || null } } });
      toast(t("expenses.claim.done"));
      onClaimed?.();
      onClose();
      void navigate({ to: "/expenses", search: { tab: "claims" } });
    } catch {
      // The dialog shows the failure.
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !loading && onClose()}>
      <DialogContent size="s" closeLabel={t("expenses.claim.close")}>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {count === 1
                ? t("expenses.claim.titleOne", { total: formatMoneyValue(total) })
                : t("expenses.claim.title", {
                    count: String(count),
                    total: formatMoneyValue(total),
                  })}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="claim-title">{t("expenses.claim.name")}</Label>
            <Input
              id="claim-title"
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              aria-describedby="claim-title-hint"
            />
            <p id="claim-title-hint" className="text-xs text-muted-foreground">
              {t("expenses.claim.nameHint")}
            </p>
          </div>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {t("expenses.claim.failed", { message: failure })}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={loading} onClick={onClose}>
              {t("expenses.claim.cancel")}
            </Button>
            <Button type="submit" disabled={loading}>
              {t("expenses.claim.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
