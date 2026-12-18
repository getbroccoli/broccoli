import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { calendarDayOf } from "@getbroccoli/web-sdk/format";
import { DatePicker, Input, Label } from "@getbroccoli/web-sdk/ui";
import { Info } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  ClaimedExpensesDocument,
  ExpenseClaimDocument,
  ExpenseClaimsDocument,
  MarkClaimsPaidDocument,
} from "../__generated__/graphql";
import { SELECT_CLASS } from "../ExpensePage/fieldStyles";
import { type Money, selectedTotal } from "../expenseText";
import { t } from "../i18n";

import { dialogActions, ManagementDialog } from "./actionDialog";
import { PaidClaimTable } from "./PaidClaimTable";

type PaidClaim = {
  id: string;
  title: string;
  employeeName: string;
  total: Money;
  hasBank: boolean;
};

const METHODS = ["BANK_TRANSFER", "PAYROLL", "OTHER"] as const;

/** Marks the selected claims paid with one date, method and reference. */
export function MarkPaidDialog({
  claims,
  onClose,
  onPaid,
}: {
  claims: PaidClaim[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const today = calendarDayOf(new Date(), "Europe/London");
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<(typeof METHODS)[number]>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [mark, { loading, error, payloadError }] = usePayloadMutation(MarkClaimsPaidDocument, {
    refetch: [ExpenseClaimsDocument, ClaimedExpensesDocument, ExpenseClaimDocument],
  });
  const total = selectedTotal(claims, new Set(claims.map(({ id }) => id)));
  const missing = method === "BANK_TRANSFER" ? claims.find((claim) => !claim.hasBank) : undefined;
  const failure = missing
    ? t("management.missingBank", { name: missing.employeeName || t("management.column.employee") })
    : (payloadError?.message ?? error?.message);
  const count = claims.length;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (missing) return;
    try {
      await mark({
        variables: {
          input: {
            claimIds: claims.map(({ id }) => id),
            paidOn,
            method,
            reference: reference.trim() || null,
          },
        },
      });
      toast(
        count === 1
          ? t("management.markedPaidOne")
          : t("management.markedPaid", { count: String(count) }),
      );
      onPaid();
      onClose();
    } catch {
      // The dialog shows the failure.
    }
  };

  const title =
    count === 1
      ? t("management.markPaidTitleOne")
      : t("management.markPaidTitle", { count: String(count) });

  return (
    <ManagementDialog size="m" title={title} loading={loading} onClose={onClose} onSubmit={submit}>
      <PaidClaimTable claims={claims} total={total} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="paid-on">{t("management.paidOn")}</Label>
        <DatePicker
          id="paid-on"
          aria-label={t("management.paidOn")}
          value={paidOn}
          placeholder={t("management.paidOn")}
          toDate={today}
          onChange={setPaidOn}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="paid-method">{t("management.method")}</Label>
        <select
          id="paid-method"
          className={SELECT_CLASS}
          value={method}
          aria-describedby="paid-method-hint"
          onChange={(event) => setMethod(event.target.value as (typeof METHODS)[number])}
        >
          {METHODS.map((each) => (
            <option key={each} value={each}>
              {t(`management.method.${each}`)}
            </option>
          ))}
        </select>
        <p id="paid-method-hint" className="text-xs text-muted-foreground">
          {t("management.methodHint")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="paid-reference">{t("management.reference")}</Label>
        <Input
          id="paid-reference"
          value={reference}
          maxLength={35}
          aria-describedby="paid-reference-hint"
          onChange={(event) => setReference(event.target.value)}
        />
        <p id="paid-reference-hint" className="text-xs text-muted-foreground">
          {t("management.referenceHint")}
        </p>
      </div>
      <p className="flex gap-2 rounded-lg bg-green-100 px-3 py-2 text-sm text-green-900">
        <Info className="mt-0.5 shrink-0" size={16} />
        {t("management.noMoney")}
      </p>
      {dialogActions({
        failure,
        onClose,
        loading,
        disabled: loading || !!missing,
        label: t("management.markPaid"),
      })}
    </ManagementDialog>
  );
}
