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
import { refusedFields } from "../expenseText";
import { t } from "../i18n";
import { LimitNotice } from "../LimitNotice";

import { CLAIM_TITLE_MAX } from "./claimSaved";
import { useClaimExpenses } from "./useClaimExpenses";

type Props = {
  expenseIds: string[];
  /** The expenses' own total, shown until the server says what the claim pays. */
  total: string;
  onClose: () => void;
  /** After the claim went in, before My claims opens. */
  onClaimed?: () => void;
};

/** Claims the picked expenses as one claim with an optional title, then opens My claims. */
export function ClaimDialog({ expenseIds, total, onClose, onClaimed }: Props) {
  const [title, setTitle] = useState("");
  const { claim, loading, failure } = useClaimExpenses();
  const { data, error: quoteError } = useQuery(ExpenseClaimQuoteDocument, {
    variables: { expenseIds },
    // An edited expense or another claim changes this preview, and no nudge names it.
    fetchPolicy: "network-only",
  });
  const quote = data?.expenseClaimQuote;
  const pays = quote ? formatMoneyValue(quote.total) : total;
  const count = expenseIds.length;
  const problem = quoteError
    ? quoteErrorText(quoteError)
    : failure
      ? t("expenses.claim.failed", { message: failure })
      : quote?.refusal;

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
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={loading} onClick={onClose}>
              {t("expenses.claim.cancel")}
            </Button>
            <Button type="submit" disabled={loading || !quote || quote.refusal !== null}>
              {t("expenses.claim.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The API's sentence when it refuses these expenses, such as two currencies. */
function quoteErrorText(error: Parameters<typeof refusedFields>[0] & { message: string }): string {
  return refusedFields(error).length > 0 ? error.message : t("expenses.claim.quoteFailed");
}
