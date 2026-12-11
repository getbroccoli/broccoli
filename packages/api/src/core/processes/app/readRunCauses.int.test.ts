import { MANAGER_APPROVAL } from "@getbroccoli/sdk/approvals";

import {
  ADMIN,
  approvalParticipants,
  approvalRequest,
  approvalToday,
  calendarDate,
  expect,
  observeApprovals,
  processService,
  test,
} from "#test/support";
import { WELCOME_NEW_STARTER } from "../domain";

test("reads a decided approval as its process and the outcome it gave", async ({ orm, seed }) => {
  const { sam, mia, manager } = await approvalParticipants(orm, seed);
  const { transact, approvals, tasks, processes } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const {
    needsYou: [decision],
  } = await tasks.listMyTasks(manager);
  const rejection = { code: "rejected", comment: "Clashes with the release week." };
  await tasks.markDone(manager, decision!.id, { result: rejection });
  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);

  const causes = await processes.readRunCauses([run!.id]);

  expect(causes.get(run!.id)).toEqual({
    processName: "Manager approval",
    outcome: {
      ...rejection,
      label: "Rejected",
      byEmployeeId: mia.id,
      at: expect.any(Date) as unknown,
    },
  });
});

test("reads the outcome at the moment the task that gave it was finished", async ({
  orm,
  seed,
}) => {
  const { sam, manager } = await approvalParticipants(orm, seed);
  const { transact, approvals, tasks, processes } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const {
    needsYou: [decision],
  } = await tasks.listMyTasks(manager);
  await tasks.markDone(manager, decision!.id, { result: { code: "approved", comment: null } });
  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  const [decided] = (await tasks.readTaskHistory(manager, decision!.id, {})).edges;

  const causes = await processes.readRunCauses([run!.id]);

  expect(causes.get(run!.id)?.outcome?.at).toEqual(decided!.node.occurredAt);
});

test("reads a run that gave no outcome as only its process", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const processes = processService(orm, { today: () => calendarDate("2026-12-03") });
  const started = await processes.startRun(ADMIN, {
    processKey: WELCOME_NEW_STARTER,
    recordId: employee.id,
  });

  const causes = await processes.readRunCauses([started.run.id]);

  expect(causes.get(started.run.id)).toEqual({
    processName: "Welcome a new starter",
    outcome: null,
  });
});

test("leaves out an id no run has", async ({ orm }) => {
  const processes = processService(orm, { today: () => approvalToday() });

  const causes = await processes.readRunCauses([
    "00000000-0000-4000-8000-000000000000",
    "not-a-run",
  ]);

  expect(causes.size).toBe(0);
});
