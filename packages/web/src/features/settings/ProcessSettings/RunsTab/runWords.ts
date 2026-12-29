import type { ProcessRunFieldsFragment } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { t } from "@/i18n";

export const RUN_TONES = {
  IN_PROGRESS: "PENDING",
  FINISHED: "POSITIVE",
  CANCELLED: "NEUTRAL",
} as const;

/** Who or what a run is about. */
export function aboutWords({ subject }: ProcessRunFieldsFragment): string {
  return subject ? personName(subject) : t("processRuns.about.record");
}
