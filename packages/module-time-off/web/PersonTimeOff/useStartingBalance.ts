import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";

import {
  AllowanceHistoryDocument,
  CarriedOverDaysPreviewDocument,
  OpeningBalancePreviewDocument,
  SetCarriedOverDaysDocument,
  SetOpeningBalanceDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";
import type { StartingBalanceChange } from "./startingBalance";

/** Previews a starting balance and saves it, once however often the save is tried. */
export function useStartingBalance(change: StartingBalanceChange | null, requestId: string) {
  const extraDays = change?.kind === "EXTRA_DAYS" ? change.input : undefined;
  const allLeft = change?.kind === "ALL_LEFT" ? change.input : undefined;
  const carriedOver = useQuery(CarriedOverDaysPreviewDocument, {
    variables: { input: extraDays! },
    skip: !extraDays,
    // Bookings by others change it, so it is never read from the cache.
    fetchPolicy: "network-only",
  });
  const opening = useQuery(OpeningBalancePreviewDocument, {
    variables: { input: allLeft! },
    skip: !allLeft,
    // Bookings by others change it, so it is never read from the cache.
    fetchPolicy: "network-only",
  });
  const [setCarriedOver, carriedOverSave] = usePayloadMutation(SetCarriedOverDaysDocument, REFETCH);
  const [setOpening, openingSave] = usePayloadMutation(SetOpeningBalanceDocument, REFETCH);
  const asked = change?.kind === "ALL_LEFT" ? opening : carriedOver;
  const [saved, setSaved] = useState<StartingBalanceChange["kind"] | null>(null);

  /** Whether it was saved; a refusal shows in the dialog, anything else may work on a second try. */
  const save = async (comment: string): Promise<boolean> => {
    if (!change) {
      return false;
    }
    setSaved(change.kind);
    const words = { comment: comment.trim(), requestId };
    try {
      await (change.kind === "EXTRA_DAYS"
        ? setCarriedOver({ variables: { input: { ...change.input, ...words } } })
        : setOpening({ variables: { input: { ...change.input, ...words } } }));
      return true;
    } catch (error) {
      if (!(error instanceof PayloadFailure)) toast.error(t("people.panel.timeOff.adjust.failed"));
      return false;
    }
  };

  return {
    preview:
      !change || asked.loading || asked.error
        ? undefined
        : change.kind === "EXTRA_DAYS"
          ? carriedOver.data?.carriedOverDaysPreview
          : opening.data?.openingBalancePreview,
    previewFailed: change !== null && Boolean(asked.error),
    save,
    saving: carriedOverSave.loading || openingSave.loading,
    refusal: (saved === "ALL_LEFT" ? openingSave : carriedOverSave).payloadError,
  };
}

// The payload updates the card's figures in the cache; only the history needs the server.
const REFETCH = { refetch: [AllowanceHistoryDocument] };
