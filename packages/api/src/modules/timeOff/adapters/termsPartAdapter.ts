import type { ModuleDependencies } from "../../../core/moduleManifest";
import { type CalendarDate, todayInLondon } from "../../../utils";
import { createEmployeeReadService, type TermsPartPort } from "../../employees";
import {
  copyTermsPolicies,
  planPolicyPublish,
  readPolicyPublishSuggestions,
  type TimeOffService,
} from "../app";
import { timeOffPolicyRepository } from "../db";

/** Terms lock, clone and publish their time off rules through this; the locks cover the policy tables whole. */
export function createTermsPartAdapter({
  orm,
  timeOff,
  today = todayInLondon,
}: Pick<ModuleDependencies, "orm"> & {
  timeOff: Pick<TimeOffService, "ensureAllowances" | "lockPolicies">;
  today?: () => CalendarDate;
}): TermsPartPort {
  const employeeReads = createEmployeeReadService({ orm });
  return {
    lockForWrites: (ctx, tx) => timeOff.lockPolicies(ctx, tx),
    lockForReads: (tx) => timeOffPolicyRepository(tx).sharePolicies(),
    copy: (ctx, tx, input) => copyTermsPolicies(ctx, tx, { ...input, date: today() }),
    readUnpublishedTermsIds: (db, termsIds) =>
      timeOffPolicyRepository(db).findTermsWithDrafts(termsIds),
    readPublishSuggestions: (tx, input) => readPolicyPublishSuggestions(employeeReads, tx, input),
    planPublish: (tx, input) => planPolicyPublish({ employeeReads, timeOff }, tx, input),
  };
}
