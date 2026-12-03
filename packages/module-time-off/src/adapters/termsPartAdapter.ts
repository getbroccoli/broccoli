import { type CalendarDate, todayInLondon } from "@broccoli/sdk/dates";
import type { Employees, TermsPartPort } from "@broccoli/sdk/employees";
import type { Records } from "@broccoli/sdk/records";

import {
  copyTermsPolicies,
  planPolicyPublish,
  readPolicyPublishSuggestions,
  type TimeOffService,
} from "../app";
import { timeOffPolicyRepository } from "../db";

/** Terms lock, clone and publish their time off rules through this; both locks hold the `time_off_policies` table, as every policy writer takes it. */
export function createTermsPartAdapter({
  timeOff,
  employees,
  records,
  today = todayInLondon,
}: {
  timeOff: Pick<TimeOffService, "ensureAllowances" | "lockPolicies">;
  employees: Employees;
  records: Records;
  today?: () => CalendarDate;
}): TermsPartPort {
  return {
    lockForWrites: (ctx, tx) => timeOff.lockPolicies(ctx, tx),
    lockForReads: (tx) => timeOffPolicyRepository(tx).sharePolicies(),
    copy: (ctx, tx, input) => copyTermsPolicies(ctx, tx, { ...input, today }),
    readUnpublishedTermsIds: (db, termsIds) =>
      timeOffPolicyRepository(db).findTermsWithDrafts(termsIds),
    readPublishSuggestions: (tx, input) => readPolicyPublishSuggestions(employees, tx, input),
    planPublish: (tx, input) => planPolicyPublish({ employees, records, timeOff }, tx, input),
  };
}
