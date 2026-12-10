import { ormOf, sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { ManualProcessDeclaration } from "@getbroccoli/sdk/processes";

import {
  ADMIN,
  assignedPageProcess,
  deleteAllEmployees,
  dispatch,
  eventPageProcess,
  expect,
  lockWait,
  saveStep,
  screenRunPerson,
  screenRunProcess,
  SYSTEM,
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

test("the first action save of a revised process commits alongside a workspace reset", async ({
  orm,
  seed,
  transact,
}) => {
  const starter = await screenRunPerson(orm, seed);
  const subject = starter.user!.employeeId!;
  // Put Dispatch first even when the database already contains built-in processes.
  await orm.execute(sql`insert into processes (id, key, name, description)
    values ('00000000-0000-4000-8000-000000000001', 'example/dispatch', 'Dispatch', '')`);
  const page = { kind: "page", key: "review", page: "review", results: ["save"] } as const;
  const build = (note: string) =>
    screenRunProcess(orm, starter, {
      processes: [
        {
          ...dispatch,
          subject: { recordType: "example" },
          steps: [
            page,
            {
              ...saveStep,
              after: ["review"],
              action: { name: "test.note", params: { note } },
            },
          ],
        },
        {
          key: "event",
          trigger: { kind: "on_event", event: "example.happened" },
          subject: { recordType: "example" },
          steps: [{ ...page, assignee: { kind: "subject" } }],
        },
      ],
      triggeringEvents: {
        "example.happened": {
          recordType: "example",
          recordIds: () => [subject],
          payloadFor: (payload) => payload,
        },
      },
    });
  const original = build("Original");
  const previous = await original.start();
  await original.answer(previous.id, 1, "save");
  await transact((tx) =>
    original.service.startRunsOnEvents(SYSTEM, tx, [
      { id: "first", type: "example.happened", payload: { id: subject } },
    ]),
  );
  const revised = build("Revised");
  const { id } = await revised.start();
  const wait = lockWait(orm);
  const reset = transact(async (tx) => {
    const db = ormOf(tx);
    // Pause the reset's ordered scan after Dispatch, before it locks the event process.
    await db.execute(
      sql`declare reset_processes cursor for select key from processes order by id for no key update`,
    );
    expect((await db.execute(sql`fetch next from reset_processes`)).rows).toEqual([
      { key: "example/dispatch" },
    ]);
    await db.execute(sql`set local deadlock_timeout = '1ms'`);
    await wait.hold(tx);
    const remaining = await db.execute(sql`fetch all from reset_processes`);
    expect(remaining.rows).toContainEqual({ key: "example/event" });
    await db.execute(sql`select id from tasks order by id for update`);
    await db.execute(sql`lock table employments in share row exclusive mode`);
  });
  const results = await wait.during(reset, () => revised.answer(id, 1, "save"));
  for (const result of results) if (result.status === "rejected") throw result.reason;
  const versions = await orm.execute(sql`select distinct process_version_id from process_runs
    where id in (${previous.id}, ${id}) and status = 'finished'`);
  expect(versions.rows).toHaveLength(2);
});

test.for([
  { opensOn: "an action", status: "finished" },
  { opensOn: "a page", status: "in_progress" },
])(
  "an event run that opens on $opensOn locks every event process before its own",
  async ({ opensOn, status }, { orm, seed, transact }) => {
    const starter = await screenRunPerson(orm, seed);
    const subject = starter.user!.employeeId!;
    await orm.execute(sql`insert into processes (id, key, name, description)
    values ('00000000-0000-4000-8000-000000000001', 'example/other', 'Other', '')`);
    const onEvent = (key: string, event: string, steps: ManualProcessDeclaration["steps"]) => ({
      key,
      trigger: { kind: "on_event", event } as const,
      subject: { recordType: "example" },
      steps,
    });
    const about = {
      recordType: "example",
      recordIds: () => [subject],
      payloadFor: (payload: unknown) => payload,
    };
    const page = { kind: "page", key: "review", page: "review", results: ["save"] } as const;
    const { service } = screenRunProcess(orm, starter, {
      processes: [
        onEvent("notify", "example.happened", [
          opensOn === "a page"
            ? { ...page, assignee: { kind: "subject" } }
            : { ...saveStep, after: [], action: { name: "test.note", params: { note: "Sent" } } },
        ]),
        onEvent("other", "example.other", [{ ...page, assignee: { kind: "subject" } }]),
      ],
      triggeringEvents: { "example.happened": about, "example.other": about },
    });
    const wait = lockWait(orm);
    // A later event, or an action's, may start a run of the other process after the employments.
    const holding = transact(async (tx) => {
      await ormOf(tx).execute(
        sql`select id from processes where key = 'example/other' for no key update`,
      );
      await wait.hold(tx);
    });
    const event = { id: "first", type: "example.happened" as const, payload: { id: subject } };
    const results = await wait.during(holding, () =>
      transact((tx) => service.startRunsOnEvents(SYSTEM, tx, [event])),
    );
    for (const result of results) if (result.status === "rejected") throw result.reason;
    const runs = await orm.execute(sql`select status from process_runs`);
    expect(runs.rows).toEqual([{ status }]);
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
