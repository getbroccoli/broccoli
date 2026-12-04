import { ormOf, sql, type Orm, type Transact } from "@broccoli/sdk/db";

import {
  ADMIN,
  assignedPageProcess,
  deleteAllEmployees,
  eventPageProcess,
  expect,
  lockWait,
  screenRunPerson,
  test,
} from "#test/support";

test("deleting the holder commits while their answer waits for employments", async ({
  orm,
  seed,
  transact,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const { taskId, id } = await run.handOff();
  const results = await deleteWhileWaiting(orm, transact, run.manager.user!.employeeId!, () =>
    run.service.submitTaskPageResult(run.manager, {
      taskId,
      visit: 3,
      result: "return",
      state: {},
    }),
  );
  const tasks = await orm.execute(sql`select id from tasks`);
  const stored = await run.read(id);
  expect(results).toMatchObject([
    { status: "fulfilled" },
    { status: "rejected", reason: { code: "NOT_FOUND", message: "No task has this id." } },
  ]);
  expect(tasks.rows).toEqual([]);
  expect(stored).toMatchObject({ status: "in_progress" });
});

test("an event gives the open visit to its new holder while the old holder is deleted", async ({
  orm,
  seed,
  transact,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const [visit] = await run.openVisits();
  const next = await screenRunPerson(orm, seed, "next@example.com");
  await seed.manager(run.subject, next.user!.employeeId);
  const results = await deleteWhileWaiting(
    orm,
    transact,
    run.manager.user!.employeeId!,
    run.publish,
  );
  const tasks = await orm.execute(sql`select id, assignee_employee_id, status from tasks`);
  const visits = await run.openVisits();
  for (const result of results) if (result.status === "rejected") throw result.reason;
  expect(tasks.rows).toMatchObject([
    { assignee_employee_id: next.user!.employeeId, status: "to_do" },
  ]);
  expect(visits).toEqual([{ ...visit, task_id: tasks.rows[0]!.id }]);
});

test.for(["reset", "answer"] as const)(
  "a workspace reset leaves no runs or tasks when %s locks first",
  async (first, { orm, seed, transact }) => {
    const wait = lockWait(orm);
    let holdAnswer = false;
    const run = await assignedPageProcess(orm, seed, {
      transact: (work) =>
        transact(async (tx) => {
          const result = await work(tx);
          if (holdAnswer) await wait.hold(tx);
          return result;
        }),
    });
    const { taskId } = await run.handOff();
    holdAnswer = first === "answer";
    const answer = () =>
      run.service.submitTaskPageResult(run.manager, {
        taskId,
        visit: 3,
        result: "return",
        state: {},
      });
    const reset = () =>
      transact(async (tx) => {
        await deleteAllEmployees(orm)(ADMIN, tx);
        if (first === "reset") await wait.hold(tx);
      });
    const [leading, following] =
      first === "reset" ? await wait.during(reset(), answer) : await wait.during(answer(), reset);
    const runs = await orm.execute(sql`select id from process_runs`);
    const tasks = await orm.execute(sql`select id from tasks`);
    if (leading.status === "rejected") throw leading.reason;
    if (first === "answer" && following.status === "rejected") throw following.reason;
    if (first === "reset")
      expect(following).toMatchObject({
        status: "rejected",
        reason: { code: expect.stringMatching(/^(NOT_FOUND|CONFLICT)$/) as unknown },
      });
    expect(runs.rows).toEqual([]);
    expect(tasks.rows).toEqual([]);
  },
);

function deleteWhileWaiting(
  orm: Orm,
  transact: Transact,
  employeeId: string,
  operation: () => Promise<unknown>,
) {
  const wait = lockWait(orm);
  const deleting = transact(async (tx) => {
    // deleteWithHistory holds this lock before the employee deletion cascades to tasks.
    await ormOf(tx).execute(sql`lock table employments in share row exclusive mode`);
    // Have the deleting backend detect a cycle before the answer's automatic retry can hide it.
    await ormOf(tx).execute(sql`set local deadlock_timeout = '1ms'`);
    await wait.hold(tx);
    await ormOf(tx).execute(sql`delete from employees where id = ${employeeId}`);
  });
  return wait.during(deleting, operation);
}
