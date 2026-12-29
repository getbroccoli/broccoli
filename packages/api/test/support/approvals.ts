import type { Orm } from "@getbroccoli/sdk/db";
import type { DomainEvents } from "@getbroccoli/sdk/events";
import { type ApprovalRequest, MANAGER_APPROVAL } from "@getbroccoli/sdk/approvals";

import { approvalService, processService, transactWithApprovals } from "./processService";
import { taskService } from "./services";
import { calendarDate } from "./calendarDate";
import { signedIn } from "./signedIn";
import type { TestSeed } from "./testSeed";

export const approvalToday = () => calendarDate("2026-12-01");

export function approvalRequest(requesterEmployeeId: string): ApprovalRequest {
  return {
    approvalProcessKey: MANAGER_APPROVAL,
    record: { recordType: "employee", recordId: requesterEmployeeId },
    requesterEmployeeId,
    title: "Approve Sam's leave, 2–4 Dec",
    description: "Annual leave, 2.5 days.",
  };
}

/**
 * An approval of three expense lines, stored as tasks so API tests need no module. Items keep this
 * order: the train, the hotel, the dinner.
 */
export async function itemApprovalRequest(
  seed: TestSeed,
  requesterEmployeeId: string,
  { requireRejectReason = true }: { requireRejectReason?: boolean } = {},
) {
  const lines = [];
  for (const title of ["Train to Leeds", "Hotel in Leeds", "Team dinner"]) {
    lines.push(await seed.task({ assigneeEmployeeId: requesterEmployeeId, title }));
  }
  const request: ApprovalRequest = {
    ...approvalRequest(requesterEmployeeId),
    title: "Approve Sam's Leeds trip",
    description: "Three expenses, £412.",
    items: lines.map((line) => ({ record: { recordType: "task", recordId: line.id } })),
    requireRejectReason,
  };
  return { request, lines };
}

export async function approvalParticipants(orm: Orm, seed: TestSeed) {
  const sam = await seed.employee({ firstName: "Sam" });
  const mia = await seed.employee({ firstName: "Mia" });
  await seed.manager(sam.id, mia.id);
  return {
    sam,
    mia,
    requester: signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE"] }),
    manager: signedIn(orm, { employeeId: mia.id, profiles: ["EMPLOYEE"] }),
  };
}

/**
 * Captures the approval outcomes delivered to a feature before commit. Tasks decide approval tasks
 * through the processes completion service, as in the server.
 */
export function observeApprovals(
  orm: Orm,
  {
    recordTypes,
    readTaskApprovalRecords,
  }: Pick<ProcessServiceOptions, "recordTypes" | "readTaskApprovalRecords"> = {},
) {
  const finished: DomainEvents["approvals.approval_finished"][] = [];
  const today = approvalToday;
  const transact = transactWithApprovals(orm, { today, recordTypes }, (_tx, events) => {
    for (const event of events) {
      if (event.type === "approvals.approval_finished") finished.push(event.payload);
    }
    return Promise.resolve();
  });
  const options = { today, transact, recordTypes, readTaskApprovalRecords };
  const processes = processService(orm, options);
  const approvals = approvalService(orm, options);
  const tasks = taskService(orm, {
    transact,
    outcomeLabels: (db, taskId) => processes.readOutcomeLabels(db, taskId),
    decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
  });
  return { approvals, processes, tasks, transact, finished };
}

type ProcessServiceOptions = NonNullable<Parameters<typeof processService>[1]>;
