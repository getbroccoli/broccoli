import type { Orm, Tx } from "../../../core/db";
import type { SecurityContext } from "../../../core/security";
import { type CalendarDate, coversDate } from "../../../utils";
import {
  applyAssignmentPlan,
  type AssignmentOwner,
  type EmployeeReadService,
  isSameOwner,
  type PartReach,
  plannedRowsReplaced,
  type TermsPartPublish,
} from "../../employees";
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
  employeeReads: EmployeeReadService;
  timeOff: Pick<TimeOffService, "ensureAllowances">;
}

/** Gives the clone an unpublished copy of the rules the source terms have on `date`, each under a policy of its own. */
export async function copyTermsPolicies(
  tx: Tx,
  { fromTermsId, toTermsId, date }: { fromTermsId: string; toTermsId: string; date: CalendarDate },
): Promise<void> {
  const repository = timeOffPolicyRepository(tx);
  // Held as every policy writer holds it, so no version changes between the reads below.
  await repository.lockPolicies();
  const versions = new Map(
    (await repository.findAll()).flatMap(({ versions: all }) => all.map((v) => [v.id, v])),
  );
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

/** The terms among `termsIds` with unpublished time off rules or stops. */
export async function readTermsWithPolicyDrafts(
  db: Orm | Tx,
  termsIds: readonly string[],
): Promise<Set<string>> {
  const drafts = (await timeOffPolicyRepository(db).findAll())
    .flatMap(({ versions }) => versions)
    .filter(({ status, termsId }) => status === "draft" && termsId && termsIds.includes(termsId));
  return new Set(drafts.map(({ termsId }) => termsId!));
}

/** Each owner the terms' unpublished rules would reach from `from`, with whom they reach. */
export async function readPolicyPublishSuggestions(
  employeeReads: EmployeeReadService,
  tx: Tx,
  { termsId, from }: { termsId: string; from: CalendarDate },
): Promise<PartReach[]> {
  const reaches = [];
  for (const publish of await planPolicies(tx, termsId, from)) {
    for (const ownerPlan of publish.owners) {
      reaches.push({
        owner: ownerPlan.owner,
        versionId: publish.version.id,
        reachedIds: await readPolicyReach(employeeReads, tx, publish, ownerPlan, from),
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
  const allPolicies = await timeOffPolicyRepository(tx).findAll();
  return {
    versions: policies.map(({ version }) => version),
    owners: policies.flatMap((publish) => publish.owners.map(({ owner }) => owner)),
    refuse(owners) {
      for (const publish of policies) refuseCountsChangesOf(publish, owners, allPolicies);
    },
    apply: (ctx, publishTx, input) =>
      applyPublish(dependencies, ctx, publishTx, { ...input, policies }),
  };
}

/** Keeps the allowances of the people the week reached, then publishes each type's rules and keeps theirs. */
async function applyPublish(
  { timeOff, employeeReads }: PolicyPublishDependencies,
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
      employeeReads,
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
  employeeReads: EmployeeReadService,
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
    await appendRulesHistory(ctx, tx, owner, policy.timeOffType, {
      before: replaced && {
        ...versionOf([policy], replaced.versionId),
        startDate: replaced.startDate,
      },
      after: { ...version, startDate: plan.added[0]?.startDate ?? from },
    });
    for (const planned of plannedRowsReplaced(lane, plan)) {
      await appendRulesHistory(ctx, tx, owner, policy.timeOffType, {
        before: { ...versionOf([policy], planned.versionId), startDate: planned.startDate },
        after: null,
      });
    }
    for (const id of await employeesOf(employeeReads, tx, owner)) people.add(id);
  }
  await repository.publishVersion(version.id);
  return [...people];
}
