import { CalendarBlank } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { CancelChangeDialog, shortDate } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";

import { CancelTermsChangeDocument, type CancelTermsChangeMutation } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetTermsChange } from "../../cache";
import { TermsName } from "./TermsName";

type Props = {
  employeeId: string;
  firstName: string;
  /** The terms moved to; null terms: a move to no terms. */
  period: { termsId: string | null; termsName: string; startDate: string };
  /** The terms the person stays on when the move is cancelled. */
  staysOn: string;
  linksToSettings: boolean;
  /** Admins may cancel it. */
  canCancel: boolean;
};

type CancelTermsChangeError = CancelTermsChangeMutation["employees"]["cancelTermsChange"]["error"];

/**
 * A move to other terms, or to no terms, that has not started, "From 1 Dec 2026: Scotland", and its
 * Cancel change.
 */
export function PlannedMove({
  employeeId,
  firstName,
  period,
  staysOn,
  linksToSettings,
  canCancel,
}: Props) {
  const [asking, setAsking] = useState(false);
  const [cancelChange, { loading }] = usePayloadMutation(CancelTermsChangeDocument, {
    update: (cache) => forgetTermsChange(cache, employeeId),
  });
  const cancel = async () => {
    try {
      await cancelChange({ variables: { input: { employeeId, startDate: period.startDate } } });
      toast(t("people.panel.terms.cancelled"));
    } catch (error) {
      const refused =
        error instanceof PayloadFailure ? (error.payloadError as CancelTermsChangeError) : null;
      toast.error(
        refused?.__typename === "ConflictError"
          ? refused.message
          : t("people.panel.terms.cancelFailed"),
      );
    }
    setAsking(false);
  };
  return (
    <div className="mx-3 mt-2.5 flex items-center gap-2 rounded-lg bg-sidebar px-3 py-1.5 text-sm">
      <CalendarBlank aria-hidden className="shrink-0" />
      <span className="flex-1">
        <span className="font-semibold">
          {t("people.panel.terms.plannedFrom", { date: shortDate(period.startDate) })}
        </span>{" "}
        {period.termsId ? (
          <TermsName
            period={{ ...period, termsId: period.termsId }}
            linksToSettings={linksToSettings}
          />
        ) : (
          <span className="font-semibold">{period.termsName}</span>
        )}
      </span>
      {canCancel && (
        <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
          {t("people.panel.terms.cancelChange")}
        </Button>
      )}
      <CancelChangeDialog
        body={
          asking ? t("people.panel.terms.cancelBody", { name: firstName, terms: staysOn }) : null
        }
        pending={loading}
        onConfirm={() => void cancel()}
        onClose={() => setAsking(false)}
      />
    </div>
  );
}
