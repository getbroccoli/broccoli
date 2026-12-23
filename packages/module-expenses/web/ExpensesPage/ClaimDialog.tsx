import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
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

import { ExpenseClaimQuoteDocument } from "../__generated__/graphql";
import type { Money } from "../expenseText";
import { t } from "../i18n";
import { LimitNotice } from "../LimitNotice";

import { CLAIM_TITLE_MAX } from "./claimSaved";
import { useClaimExpenses } from "./useClaimExpenses";

type Props = {
  expenseIds: string[];
  /** The expenses' own total, shown until the server says what the claim pays. */
  total: Money;
  onClose: () => void;
  /** After the claim went in, before My claims opens. */
  onClaimed?: () => void;
};

/** Claims the picked expenses as one claim with an optional title, then opens My claims. */
export function ClaimDialog({ expenseIds, total, onClose, onClaimed }: Props) {
  const [title, setTitle] = useState("");
  const { claim, loading, failure } = useClaimExpenses();
  const { data, loading: quoting } = useQuery(ExpenseClaimQuoteDocument, {
    variables: { expenseIds },
  });
  const quote = data?.expenseClaimQuote;
  const pays = formatMoneyValue(quote?.total ?? total);
  const count = expenseIds.length;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await claim(expenseIds, title.trim() || null);
      onClaimed?.();
      onClose();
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
                ? t("expenses.claim.titleOne", { total: pays })
                : t("expenses.claim.title", {
                    count: String(count),
                    total: pays,
                  })}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="claim-title">{t("expenses.claim.name")}</Label>
            <Input
              id="claim-title"
              value={title}
              maxLength={CLAIM_TITLE_MAX}
              onChange={(event) => setTitle(event.target.value)}
              aria-describedby="claim-title-hint"
            />
            <p id="claim-title-hint" className="text-xs text-muted-foreground">
              {t("expenses.claim.nameHint")}
            </p>
          </div>
          {quote?.cuts.map((cut) => (
            <LimitNotice
              key={cut.expenseId}
              text={cut.text}
              name={count > 1 ? cut.name : undefined}
            />
          ))}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {t("expenses.claim.failed", { message: failure })}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={loading} onClick={onClose}>
              {t("expenses.claim.cancel")}
            </Button>
            <Button type="submit" disabled={loading || quoting}>
              {t("expenses.claim.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
