import { type CalendarDate, coversDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  applyAssignmentPlan,
  type AssignmentOwner,
  type Employees,
  isSameOwner,
  type PartReach,
  plannedRowsReplaced,
  type TermsPartPublish,
} from "@getbroccoli/sdk/employees";
import type { Records } from "@getbroccoli/sdk/records";

import { timeOffPolicyRepository } from "../db";
import {
  type PolicyPublish,
  planPolicies,
  readPolicyReach,
  refuseCountsChangesOf,
} from "./policyPublishPlan";
import { appendRulesHistory, employeesOf, rulesChanged, versionOf } from "./policyRules";
import { publishStop } from "./policyStop";
import type { TimeOffService } from "./timeOffService";

interface PolicyPublishDependencies {
  employees: Employees;
  records: Records;
  timeOff: Pick<TimeOffService, "ensureAllowances">;
}

/** Gives the clone an unpublished copy of the rules the source terms have today, each under a policy of its own. */
export async function copyTermsPolicies(
  ctx: SecurityContext,
  tx: Tx,
  {
    fromTermsId,
    toTermsId,
    today,
  }: { fromTermsId: string; toTermsId: string; today: () => CalendarDate },
): Promise<void> {
  ctx.require("employees.MANAGE_TERMS");
  const repository = timeOffPolicyRepository(tx);
  // Held as every policy writer holds it, so no version changes between the reads below.
  await repository.lockPolicies();
  const versions = new Map(
    (await repository.findAll()).flatMap(({ versions: all }) => all.map((v) => [v.id, v])),
  );
  // Today after the lock wait, as the clone's working week reads it.
  const date = today();
  for (const row of await repository.findAssignments({ termsIds: [fromTermsId] })) {
    if (!coversDate(row, date)) {
      continue;
    }
    const policyId = await repository.insertPolicy({ timeOffTypeId: row.timeOffTypeId });
    await repository.insertVersion(policyId, {
      ...versions.get(row.versionId)!,
      status: "draft",
      termsId: toTermsId,
    });
  }
}

/** Each owner the terms' unpublished rules would reach from `from`, with whom they reach. */
export async function readPolicyPublishSuggestions(
  employees: Employees,
  tx: Tx,
  { termsId, from }: { termsId: string; from: CalendarDate },
): Promise<PartReach[]> {
  const reaches = [];
  for (const publish of await planPolicies(tx, termsId, from)) {
    for (const ownerPlan of publish.owners) {
      reaches.push({
        owner: ownerPlan.owner,
        versionId: publish.version.id,
        reachedIds: await readPolicyReach(employees, tx, publish, ownerPlan, from),
      });
    }
  }
  return reaches;
}

/** The terms' unpublished rules and stops from `from`, ready for Publish to check and apply. */
export async function planPolicyPublish(
  dependencies: PolicyPublishDependencies,
  tx: Tx,
  { termsId, from }: { termsId: string; from: CalendarDate },
): Promise<TermsPartPublish> {
  const policies = await planPolicies(tx, termsId, from);
  return {
    versions: policies.map(({ version }) => version),
    owners: policies.flatMap((publish) => publish.owners.map(({ owner }) => owner)),
    async refuse(owners) {
      if (policies.length === 0) {
        return;
      }
      const allPolicies = await timeOffPolicyRepository(tx).findAll();
      for (const publish of policies) refuseCountsChangesOf(publish, owners, allPolicies);
    },
    apply: (ctx, publishTx, input) =>
      applyPublish(dependencies, ctx, publishTx, { ...input, policies }),
  };
}

/** Keeps the allowances of the people the week reached, then publishes each type's rules and keeps theirs. */
async function applyPublish(
  { timeOff, employees, records }: PolicyPublishDependencies,
  ctx: SecurityContext,
  tx: Tx,
  {
    policies,
    owners,
    from,
    weekEmployeeIds,
  }: {
    policies: readonly PolicyPublish[];
    owners: readonly AssignmentOwner[];
    from: CalendarDate;
    weekEmployeeIds: string[];
  },
): Promise<Record<string, number>> {
  const runs = [
    await timeOff.ensureAllowances(ctx, tx, {
      employeeIds: weekEmployeeIds,
      cause: { kind: "WORKING_PATTERN_CHANGED", ref: from },
    }),
  ];
  for (const publish of policies) {
    const people = await (publish.version.stops ? publishStop : publishPolicy)(
      { employees, records },
      ctx,
      tx,
      publish,
      owners,
      from,
    );
    runs.push(
      await timeOff.ensureAllowances(ctx, tx, {
        employeeIds: people,
        cause: rulesChanged(publish.policy.id, from),
      }),
    );
  }
  return {
    allowancesCreated: runs.reduce((sum, run) => sum + run.allowancesCreated, 0),
    linesAppended: runs.reduce((sum, run) => sum + run.linesAppended, 0),
  };
}

/**
 * Publishes one policy version and gives it to each ticked owner its plan reaches, with a line in
 * the owner's history; returns the employees whose rules may have changed.
 */
async function publishPolicy(
  { employees, records }: { employees: Employees; records: Records },
  ctx: SecurityContext,
  tx: Tx,
  { version, policy, owners: plans }: PolicyPublish,
  owners: readonly AssignmentOwner[],
  from: CalendarDate,
): Promise<string[]> {
  const repository = timeOffPolicyRepository(tx);
  const people = new Set<string>();
  for (const { owner, lane, plan, refusal, replaced } of plans) {
    if (!owners.some((ticked) => isSameOwner(ticked, owner))) {
      continue;
    }
    if (!plan) {
      throw refusal;
    }
    await applyAssignmentPlan(repository, plan, (span) =>
      repository.insertAssignment({
        ...span,
        owner,
        versionId: version.id,
        timeOffPolicyId: policy.id,
        timeOffTypeId: policy.timeOffType.id,
      }),
    );
    await appendRulesHistory(records, ctx, tx, owner, policy.timeOffType, {
      before: replaced && {
        ...versionOf([policy], replaced.versionId),
        startDate: replaced.startDate,
      },
      after: { ...version, startDate: plan.added[0]?.startDate ?? from },
    });
    for (const planned of plannedRowsReplaced(lane, plan)) {
      await appendRulesHistory(records, ctx, tx, owner, policy.timeOffType, {
        before: { ...versionOf([policy], planned.versionId), startDate: planned.startDate },
        after: null,
      });
    }
    for (const id of await employeesOf(employees, tx, owner)) people.add(id);
  }
  await repository.publishVersion(version.id);
  return [...people];
}
