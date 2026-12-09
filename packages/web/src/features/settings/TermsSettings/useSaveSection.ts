import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { type WeekDraft, weekOfDraft } from "@getbroccoli/web-sdk/terms";

import { SaveTermsWorkingWeekDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TERMS_REFETCH, type Terms } from "./termsQueries";

/** Saving the open week as the terms' unpublished week. */
export function useSaveSection(terms: Terms) {
  const options = { refetch: TERMS_REFETCH };
  const [saveWeek, weekState] = usePayloadMutation(SaveTermsWorkingWeekDocument, options);

  /** Saves and says so; resolves with whether it saved. */
  const save = async (draft: WeekDraft): Promise<boolean> => {
    try {
      const input = {
        termsId: terms.id,
        ...weekOfDraft(draft),
        bankHolidayCalendar: draft.calendar,
      };
      await saveWeek({ variables: { input } });
      toast(t("terms.edit.saved", { what: t("terms.week.title"), terms: terms.name }));
      return true;
    } catch {
      toast.error(t("terms.edit.saveFailed"));
      return false;
    }
  };
  return { save, saving: weekState.loading };
}
