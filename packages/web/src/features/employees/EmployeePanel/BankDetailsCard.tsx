import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import {
  type BankAccountInput,
  type BankDetailsCard_DetailsFragment,
  EmployeeSetBankAccountDocument,
} from "@/__generated__/graphql";
import { addHistoryLine } from "@/features/records";
import { t } from "@/i18n";

import {
  BANK_FIELDS,
  type BankDraft,
  bankAccountInput,
  bankDraftOf,
  bankFieldErrors,
  formatSortCode,
  lastChangedText,
} from "./bankDetails";
import { RemoveBankDetailsDialog } from "./RemoveBankDetailsDialog";

type Props = {
  employee: { id: string; firstName: string };
  details: BankDetailsCard_DetailsFragment;
};

const EMPTY_DRAFT: BankDraft = { accountName: "", sortCode: "", accountNumber: "", rollNumber: "" };

/** The person's bank details for paying them, changed in place by those who may. */
export function BankDetailsCard({ employee, details }: Props) {
  const { account, canChange } = details;
  const { me } = useRouteContext({ from: "/_authenticated" });
  const isOwn = me.employee?.id === employee.id;
  const [draft, setDraft] = useState<BankDraft | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [setBankAccount, { loading, error, payloadError, reset }] = usePayloadMutation(
    EmployeeSetBankAccountDocument,
    {
      update: (cache, { data }) => {
        const line = data?.employees.setBankAccount.historyLine;
        if (line) addHistoryLine(cache, { recordType: "EMPLOYEE", recordId: employee.id, line });
      },
    },
  );
  const fieldErrors =
    payloadError?.__typename === "InvalidInputError" ? bankFieldErrors(payloadError.fields) : {};
  const failed = Boolean(error || payloadError) && Object.keys(fieldErrors).length === 0;

  const save = async (input: BankAccountInput | null) => {
    try {
      await setBankAccount({ variables: { input: { id: employee.id, account: input } } });
    } catch {
      return;
    }
    setDraft(null);
    setConfirmingRemove(false);
  };
  const startEditing = () => {
    reset();
    setDraft(account ? bankDraftOf(account) : EMPTY_DRAFT);
  };

  return (
    <section
      aria-label={t("people.bankDetails.title")}
      className="overflow-hidden rounded-xl border border-border"
    >
      <h3 className="flex items-center justify-between gap-2 border-b border-border/60 bg-sidebar px-3 py-2 text-[13px] font-medium">
        {t("people.bankDetails.title")}
        {canChange && account && !draft && (
          <Button variant="ghost" size="xs" onClick={startEditing}>
            {t("people.bankDetails.edit")}
          </Button>
        )}
      </h3>
      {draft ? (
        <form
          className="flex flex-col gap-3 px-3 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save(bankAccountInput(draft));
          }}
        >
          {BANK_FIELDS.map((field) => (
            <div key={field} className="flex flex-col gap-1">
              <Label htmlFor={`bank-${field}`}>{t(`people.bankDetails.${field}`)}</Label>
              <Input
                id={`bank-${field}`}
                value={draft[field]}
                autoComplete="off"
                inputMode={
                  field === "sortCode" || field === "accountNumber" ? "numeric" : undefined
                }
                aria-invalid={Boolean(fieldErrors[field])}
                aria-describedby={
                  field === "rollNumber"
                    ? `bank-${field}-hint bank-${field}-error`
                    : `bank-${field}-error`
                }
                disabled={loading}
                onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
              />
              {/* A line, not a placeholder, so it wraps on a phone instead of being cut off. */}
              {field === "rollNumber" && (
                <p id={`bank-${field}-hint`} className="text-xs text-muted-foreground">
                  {t("people.bankDetails.rollNumberHint")}
                </p>
              )}
              <FieldError id={`bank-${field}-error`} message={fieldErrors[field]} />
            </div>
          ))}
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {t("people.bankDetails.failed")}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={loading}>
              {loading ? t("people.bankDetails.saving") : t("people.bankDetails.save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => setDraft(null)}
            >
              {t("people.bankDetails.cancel")}
            </Button>
            {account && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive sm:ml-auto"
                disabled={loading}
                onClick={() => {
                  reset();
                  setConfirmingRemove(true);
                }}
              >
                {t("people.bankDetails.remove")}
              </Button>
            )}
          </div>
        </form>
      ) : account ? (
        <dl>
          <Row label={t("people.bankDetails.sortCode")} value={formatSortCode(account.sortCode)} />
          <Row label={t("people.bankDetails.accountNumber")} value={account.accountNumber} />
          <Row label={t("people.bankDetails.accountName")} value={account.accountName} />
          {account.rollNumber && (
            <Row label={t("people.bankDetails.rollNumber")} value={account.rollNumber} />
          )}
          <Row
            label={t("people.bankDetails.lastChanged")}
            value={lastChangedText(account.changedAt)}
          />
        </dl>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
          <span className="text-muted-foreground">{t("people.bankDetails.none")}</span>
          {canChange && (
            <Button variant="outline" size="sm" onClick={startEditing}>
              {t("people.bankDetails.add")}
            </Button>
          )}
        </div>
      )}
      {canChange && (
        <p className="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
          {isOwn
            ? t("people.bankDetails.ownNote")
            : t("people.bankDetails.note", { name: employee.firstName })}
        </p>
      )}
      <RemoveBankDetailsDialog
        open={confirmingRemove}
        firstName={employee.firstName}
        isOwn={isOwn}
        loading={loading}
        failed={failed}
        onOpenChange={setConfirmingRemove}
        onRemove={() => void save(null)}
      />
    </section>
  );
}

/** One label and value, side by side on wide screens and stacked on narrow ones. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 px-3 py-2 text-[13px] sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:items-center sm:gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}
