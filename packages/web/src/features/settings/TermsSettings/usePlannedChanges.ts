import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { rowBefore, weekSummary } from "@getbroccoli/web-sdk/terms";

import { CancelTermsWorkingWeekChangeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { peopleText } from "./termsDraft";
import { TERMS_REFETCH, type Terms } from "./termsQueries";

/** A planned change waiting for "Cancel change" to be confirmed, with what stays once it goes. */
type PlannedChange = { assignmentId: string; body: string };

/** Cancelling the terms' planned working weeks, each after a confirmation saying what stays. */
export function usePlannedChanges(terms: Terms) {
  const [planned, setPlanned] = useState<PlannedChange | null>(null);
  const options = { refetch: TERMS_REFETCH };
  const [cancelWeek, weekState] = usePayloadMutation(CancelTermsWorkingWeekChangeDocument, options);

  const confirm = async ({ assignmentId }: PlannedChange) => {
    try {
      await cancelWeek({ variables: { input: { assignmentId } } });
      toast(t("terms.edit.cancelled"));
    } catch (error) {
      // The server says why the change stays: started meanwhile, or already gone.
      const failure =
        error instanceof PayloadFailure
          ? (error.payloadError as { __typename: string; message: string })
          : null;
      toast.error(failure?.message ?? t("terms.edit.cancelFailed"));
    }
    setPlanned(null);
  };

  return {
    /** What stays once the asked change goes; null while none is asked. */
    body: planned?.body ?? null,
    pending: weekState.loading,
    askWeek: (version: Terms["workingWeek"][number]) => setPlanned(weekChange(terms, version)),
    close: () => setPlanned(null),
    confirm: () => planned && void confirm(planned),
  };
}

function weekChange(terms: Terms, version: Terms["workingWeek"][number]): PlannedChange {
  const before = rowBefore(terms.workingWeek, version.startDate);
  return {
    assignmentId: version.id,
    body: before
      ? t("terms.edit.weekStays", {
          week: weekSummary(before),
          people: peopleText(terms.peopleCount),
          terms: terms.name,
        })
      : t("terms.edit.weekStaysNone", { terms: terms.name }),
  };
}
