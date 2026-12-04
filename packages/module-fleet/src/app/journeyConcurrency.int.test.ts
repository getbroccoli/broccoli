import { assert } from "vitest";
import { ApplicationError } from "@broccoli/sdk";
import { ormOf, sql, type Orm } from "@broccoli/sdk/db";

import {
  checkManualProcesses,
  createBeforeCommitBus,
  createEventBus,
  createLogger,
  createManualProcessService,
  createPeopleAdapter,
  employeeRecordType,
  employeesHandle,
  expect,
  expectBlockedBy,
  fleetModule,
  recordsHandle,
  seedJob,
  signedIn,
  SYSTEM,
  taskService,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { jobRepository } from "../db";

test("reassigning a job commits when its driver finishes the journey at the same time", async ({
  orm,
  seed,
}) => {
  const fleet = await openReassignment(orm, seed);
  const next = await seed.employee();
  const jobLocked = Promise.withResolvers<void>();
  let firstReassignment = true;
  fleet.beforeCommit.subscribe(async (tx, events) => {
    if (
      firstReassignment &&
      events.some((e) => e.type === "acme.fleet.job_updated" && e.payload.fields.includes("driver"))
    ) {
      firstReassignment = false;
      const { rows } = await ormOf(tx).execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`,
      );
      // Dispatch holds the job. Let the journey take its task and wait for that job before Dispatch takes the task.
      jobLocked.resolve();
      await expectBlockedBy(orm, rows[0]!.pid);
    }
    await fleet.service.refuseDonePageTasks(tx, events);
    await fleet.service.startRunsOnEvents(SYSTEM, tx, events);
  });

  const reassign = fleet.giveResult(3, "save", { form: { driver: next.id } });
  const answer = Promise.race([jobLocked.promise, reassign]).then(() =>
    fleet.service.submitTaskPageResult(fleet.driver, {
      taskId: fleet.taskId,
      visit: 1,
      result: "finished",
      state: {},
    }),
  );
  const [saved, answered] = await Promise.allSettled([reassign, answer]);

  if (saved.status === "rejected") throw saved.reason;
  expect(firstReassignment).toBe(false);
  expect(saved.value.screenRun?.page.stepKey).toBe("board");
  if (answered.status === "fulfilled")
    expect(answered.value).toEqual({ taskId: fleet.taskId, nextTaskId: null });
  else {
    if (!(answered.reason instanceof ApplicationError)) throw answered.reason;
    expect(answered.reason).toMatchObject({
      code: "CONFLICT",
      message: "This page has already been answered.",
    });
  }
  expect(await jobRepository(orm).findByIds([fleet.jobId])).toMatchObject([
    { driverId: next.id, status: answered.status === "fulfilled" ? "done" : "planned" },
  ]);
  const open = await orm.execute(sql`
    select assignee_employee_id from tasks where record_type = 'acme.fleet.Job' and record_id = ${fleet.jobId}
      and type = 'process_page_to_do' and status = 'to_do'
  `);
  expect(open.rows.length).toBeLessThanOrEqual(1);
  for (const task of open.rows) expect(task.assignee_employee_id).toBe(next.id);
});

async function openReassignment(orm: Orm, seed: TestSeed) {
  const logger = createLogger("silent");
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const employees = employeesHandle(orm);
  const fleet = fleetModule.create({ orm, employees, records: recordsHandle(orm) });
  const { processActions: actions, triggeringEvents } = fleet;
  const recordTypes = { ...fleet.recordTypes, employee: employeeRecordType(orm) };
  const tasks = taskService(orm, { transact });
  const service = createManualProcessService({
    orm,
    transact,
    logger,
    tasks,
    employees,
    people: createPeopleAdapter({ employees }),
    actions,
    triggeringEvents,
    processes: checkManualProcesses(
      [{ ...fleet, id: fleetModule.id, dependsOn: fleetModule.dependsOn }],
      actions,
      triggeringEvents,
    ),
    recordTypes: () => recordTypes,
  });
  const employee = await seed.employee();
  const driver = signedIn(orm, {
    employeeId: employee.id,
    grants: fleet.permissions.grants!.EMPLOYEE!,
  });
  const dispatcher = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: fleet.permissions.profiles!.find(({ key }) => key === "acme.fleet.DISPATCHER")!.grants,
  });
  const jobId = await seedJob(orm, { reference: "J-1", driverId: employee.id });
  await transact((tx) =>
    service.startRunsOnEvents(SYSTEM, tx, [
      {
        id: "initial-assignment",
        type: "acme.fleet.job_updated",
        payload: { jobId, fields: ["driver"] },
      },
    ]),
  );
  const [task] = (await tasks.listMyTasks(driver)).needsYou;
  assert.exists(task);
  const { screenRun } = await service.startScreenRun(dispatcher, {
    moduleId: fleetModule.id,
    processKey: "dispatch",
    recordId: null,
  });
  assert.exists(screenRun);
  const giveResult = (visit: number, result: string, state: unknown) =>
    service.submitScreenRunResult(dispatcher, { screenRunId: screenRun.id, visit, result, state });
  await giveResult(1, "open", { selected: { jobId } });
  await giveResult(2, "reassign", {});
  return { service, beforeCommit, jobId, driver, taskId: task.id, giveResult };
}
