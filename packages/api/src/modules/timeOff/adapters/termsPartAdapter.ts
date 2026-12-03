import { type CalendarDate, todayInLondon } from "@broccoli/sdk/dates";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import { createEmployeeReadService, type TermsPartPort } from "../../employees";
import {
  copyTermsPolicies,
  planPolicyPublish,
  readPolicyPublishSuggestions,
  type TimeOffService,
} from "../app";
import { timeOffPolicyRepository } from "../db";

/** Terms lock, clone and publish their time off rules through this; both locks hold the `time_off_policies` table, as every policy writer takes it. */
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
    copy: (ctx, tx, input) => copyTermsPolicies(ctx, tx, { ...input, today }),
    readUnpublishedTermsIds: (db, termsIds) =>
      timeOffPolicyRepository(db).findTermsWithDrafts(termsIds),
    readPublishSuggestions: (tx, input) => readPolicyPublishSuggestions(employeeReads, tx, input),
    planPublish: (tx, input) => planPolicyPublish({ employeeReads, timeOff }, tx, input),
  };
}
