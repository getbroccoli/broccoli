import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { earliestChangeDate } from "@getbroccoli/sdk/employees";

import { type PolicyAssignment, timeOffPolicyRepository } from "../db";
import type { PolicyVersion, TimeOffType } from "../domain";
import { byTypeOrder } from "./readTimeOffTypes";

/** A time off type on one set of terms: its rules from today on, and any unpublished ones. */
export interface TimeOffWithPolicies {
  termsId: string;
  timeOffType: TimeOffType;
  /**
   * The terms' assignments from the start of the current leave year on, oldest first, with their
   * versions: what a change from any date it may start on replaces. None from today: not offered.
   */
  versions: TermsTimeOffRules[];
  /** The terms' unpublished rules for the type; null when there are none. */
  unpublished: PolicyVersion | null;
  /** The earliest date a change may apply from: the start of the current leave year. */
  earliestChange: CalendarDate;
}

/** A version given to terms for one type from a date to a date. */
export type TermsTimeOffRules = PolicyAssignment & { version: PolicyVersion };

type Dependencies = { orm: Orm; today: () => CalendarDate };

/** For each terms id: every time off type in list order with the terms' rules from today on. */
export async function readTermsTimeOff(
  { orm, today }: Dependencies,
  ctx: SecurityContext,
  termsIds: readonly string[],
): Promise<Map<string, TimeOffWithPolicies[]>> {
  // A holder of terms publishes its drafts with them, so reads them too; everyone else needs time off settings.
  if (!ctx.can("employees.MANAGE_TERMS")) ctx.require("timeOff.MANAGE_SETTINGS");
  const repository = timeOffPolicyRepository(orm);
  const types = (await repository.findAllTypes()).sort(byTypeOrder);
  const versions = (await repository.findAll()).flatMap((policy) =>
    policy.versions.map((version) => ({ ...version, timeOffTypeId: policy.timeOffType.id })),
  );
  const assignments = await repository.findAssignments({ termsIds });
  const date = today();
  return new Map(
    termsIds.map((termsId) => [
      termsId,
      types.map((timeOffType) => ({
        termsId,
        timeOffType,
        versions: assignments
          .filter(
            (row) =>
              "termsId" in row.owner &&
              row.owner.termsId === termsId &&
              row.timeOffTypeId === timeOffType.id &&
              (row.endDate === null || row.endDate >= earliestChangeDate(date)),
          )
          .map((row) => ({ ...row, version: versions.find(({ id }) => id === row.versionId)! })),
        unpublished:
          versions.find(
            (version) =>
              version.status === "draft" &&
              version.termsId === termsId &&
              version.timeOffTypeId === timeOffType.id,
          ) ?? null,
        earliestChange: earliestChangeDate(date),
      })),
    ]),
  );
}
