import { toast } from "sonner";

import { DiscardTermsWorkingWeekDocument } from "@/__generated__/graphql";
import { usePayloadMutation } from "@/apollo";
import { t } from "@/i18n";

import { TERMS_REFETCH } from "./termsQueries";

/** Discarding an unpublished week. */
export function useDiscardChanges() {
  const options = { refetch: TERMS_REFETCH };
  const [discardWeek, weekState] = usePayloadMutation(DiscardTermsWorkingWeekDocument, options);

  const discard = async (versionId: string) => {
    try {
      await discardWeek({ variables: { input: { versionId } } });
      toast(t("terms.edit.discarded"));
    } catch {
      toast.error(t("terms.edit.discardFailed"));
    }
  };

  return {
    discardWeek: (versionId: string) => void discard(versionId),
    discarding: weekState.loading,
  };
}
