import { z } from "zod";
import { type Orm, ormOf, sql, type Transact } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";

import {
  ADMIN,
  EXAMPLE_RECORD,
  SYSTEM,
  calendarDate,
  createLogger,
  createPeopleAdapter,
  employeesHandle,
  expect,
  expectBlockedBy,
  processService,
  recordHistory,
  saveStep,
  screenRunPerson,
  screenRunProcess,
  taskService,
  test,
} from "#test/support";
import { processRepository } from "../db";
import { WELCOME_NEW_STARTER } from "../domain";
import { createManualProcessService } from "./manualProcessService";

test("finishes a stored run on a terminal page result", async ({ orm, seed }) => {
  const run = screenRunProcess(orm, await screenRunPerson(orm, seed));
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  expect(await run.answer(id, 4, "finish")).toEqual({
    endedScreenRunId: id,
    screenRun: null,
    nextTaskId: null,
  });
  const stored = await run.read(id);
  expect(stored?.status).toBe("finished");
  expect(stored?.visits.at(-1)).toMatchObject({ visit: 4, result: "finish" });
});

test("cancels a stored run with its visits intact when the person closes it", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  const before = await run.read(id);
  await run.service.closeScreenRun(person, id);
  expect(await run.read(id)).toMatchObject({ status: "cancelled", visits: before!.visits });
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    cancelCause: "cancelled_because_person_left",
  });
});

test("ends a run the person closed while its first save was in progress", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const { service, id, save, release } = await firstSaveInProgress(orm, person, transact);
  try {
    expect(await service.closeScreenRun(person, id)).toEqual({ closedScreenRunId: id });
  } finally {
    release();
    await save;
  }
  const stored = await service.readManualProcessRun(person, id);
  expect(stored?.visits).toMatchObject([
    { visit: 1, stepKey: "pick", result: "open", values: { person: person.user!.employeeId } },
    { visit: 2, stepKey: "review", result: "save" },
    { visit: 3, stepKey: "save", result: null },
    { visit: 4, stepKey: "wait", result: null },
    { visit: 5, stepKey: "pick", result: null },
  ]);
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([
    {
      node: {
        author: { id: person.user!.userId },
        cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/3` },
      },
    },
  ]);
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    status: "cancelled",
    cancelCause: "cancelled_because_person_left",
  });
});

test("answers a save whose cancel after commit fails, keeping its change", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  let failCancel = false;
  const { service, id, save, release } = await firstSaveInProgress(orm, person, (work) => {
    if (failCancel) throw new Error("Cannot start the cancellation transaction");
    return transact(work);
  });
  try {
    expect(await service.closeScreenRun(person, id)).toEqual({ closedScreenRunId: id });
    failCancel = true;
  } finally {
    release();
  }
  const [answer] = await Promise.allSettled([save]);
  const { edges } = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(edges).toMatchObject([{ node: { cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/3` } } }]);
  expect(await processRepository(orm).findRun(id)).toMatchObject({ status: "in_progress" });
  expect(answer).toEqual({
    status: "fulfilled",
    value: { screenRun: null, endedScreenRunId: id, nextTaskId: null },
  });
});

test("reads a stored run after its module is no longer built", async ({ orm, seed, transact }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  const employees = employeesHandle(orm);
  const rebuilt = createManualProcessService({
    orm,
    transact,
    processes: [],
    actions: {},
    employees,
    people: createPeopleAdapter({ employees }),
    tasks: taskService(orm, { transact }),
    triggeringEvents: {},
    recordTypes: () => ({}),
    logger: createLogger("silent"),
  });

  expect(await rebuilt.readManualProcessRun(person, id)).toMatchObject({
    id,
    process: { id: "example/dispatch", moduleId: "example", key: "dispatch" },
    status: "in_progress",
    visits: [
      { visit: 1, stepKey: "pick", result: "open", values: { person: person.user!.employeeId } },
      { visit: 2, stepKey: "review", result: "save", values: {} },
      { visit: 3, stepKey: "save", result: null, values: {} },
      { visit: 4, stepKey: "pick", result: null, values: {} },
    ],
  });
});

test("cancels the oldest stored run when the person opens their twenty-first run", async ({
  orm,
  seed,
}) => {
  const run = screenRunProcess(orm, await screenRunPerson(orm, seed));
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  for (let i = 0; i < 19; i++) await run.start();
  expect((await run.read(id))?.status).toBe("in_progress");
  await run.start();
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    status: "cancelled",
    cancelCause: "cancelled_because_person_left",
  });
  expect((await run.read(id))!.visits).toHaveLength(4);
});

test("cancels only stored runs whose latest visit is over a day old", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  let now = new Date("2026-12-01T10:00:00Z");
  const run = screenRunProcess(orm, person, { now: () => now });
  const idle = await run.openReview();
  await run.answer(idle, 2, "save");
  const recent = await run.openReview();
  await run.answer(recent, 2, "save");
  now = new Date("2026-12-02T09:00:00Z");
  await run.answer(recent, 4, "open");
  now = new Date("2026-12-02T10:00:01Z");
  expect(await run.service.cancelIdleRuns(SYSTEM)).toBe(1);
  expect(await processRepository(orm).findRun(idle)).toMatchObject({
    status: "cancelled",
    cancelCause: "cancelled_because_person_left",
  });
  expect((await run.read(idle))!.visits).toHaveLength(4);
  expect((await run.read(recent))?.status).toBe("in_progress");
});

test("keeps a run whose save lands just before the idle check", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  let now = new Date("2026-12-01T10:00:00Z");
  const locked = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  const run = screenRunProcess(orm, person, {
    now: () => now,
    changes: [
      {
        key: "wait",
        kind: "action",
        after: [{ step: "pick", when: { result: "change" } }],
        action: { name: "test.wait", params: {} },
      },
      { ...saveStep, after: [...saveStep.after, "wait"] },
    ],
    actions: {
      "test.wait": {
        params: z.object({}),
        run: async (_, tx) => {
          const { rows } = await ormOf(tx).execute<{ pid: number }>(
            sql`select pg_backend_pid() as pid`,
          );
          locked.resolve(rows[0]!.pid);
          await release.promise;
        },
      },
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  now = new Date("2026-12-02T09:59:59Z");
  const save = run.answer(id, 4, "change");
  await Promise.race([locked.promise, save]);
  now = new Date("2026-12-02T10:00:01Z");
  const sweep = run.service.cancelIdleRuns(SYSTEM);
  try {
    await Promise.race([expectBlockedBy(orm, await locked.promise), sweep]);
  } finally {
    release.resolve();
    await Promise.all([save, sweep]);
  }

  const stored = await run.read(id);
  expect(stored?.visits.slice(3)).toMatchObject([
    { visit: 4, stepKey: "pick", result: "change" },
    { visit: 5, stepKey: "wait", result: null },
    { visit: 6, stepKey: "save", result: null },
    { visit: 7, stepKey: "pick", result: null },
  ]);
  expect({ cancelled: await sweep, status: stored?.status }).toEqual({
    cancelled: 0,
    status: "in_progress",
  });
});

test("keeps two manual runs in progress on the same linked record", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const subject = person.user!.employeeId!;
  const first = await run.openReview(subject);
  const second = await run.openReview(subject);
  await run.answer(first, 2, "save");
  await run.answer(second, 2, "save");
  expect(first).not.toBe(second);
  expect(await processRepository(orm).findRun(first)).toMatchObject({
    recordId: subject,
    status: "in_progress",
  });
  expect(await processRepository(orm).findRun(second)).toMatchObject({
    recordId: subject,
    status: "in_progress",
  });
});

test("refuses a second welcome on a record with its date-triggered run in progress", async ({
  orm,
  seed,
}) => {
  let today = calendarDate("2026-12-02");
  const processes = processService(orm, { today: () => today });
  await processes.turnOn(ADMIN, WELCOME_NEW_STARTER);
  today = calendarDate("2026-12-03");
  await seed.employee({ startDate: today });
  expect(await processes.startDueRuns(SYSTEM, today)).toMatchObject({ runsStarted: 1 });
  const [first] = await processes.listRuns(ADMIN, WELCOME_NEW_STARTER);
  const runs = processRepository(orm);
  const stored = await runs.findRun(first!.id);
  const second = { ...stored!, id: undefined, startKey: "second-date-trigger" };
  await expect(runs.insertRuns([second])).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This record already has a run of this process in progress.",
  });
  expect(await processes.listRuns(ADMIN, WELCOME_NEW_STARTER)).toHaveLength(1);
});

test("keeps manual definitions out of the legacy process list and field reads", async ({
  orm,
  seed,
  transact,
}) => {
  const processes = processService(orm);
  const before = await processes.listProcesses(ADMIN);
  const fields = await transact((tx) => processes.fieldsInUse(tx));
  expect(fields.length).toBeGreaterThan(0);
  const run = screenRunProcess(orm, await screenRunPerson(orm, seed));
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  expect((await run.read(id))?.status).toBe("in_progress");
  expect(await processes.listProcesses(ADMIN)).toEqual(before);
  expect(await transact((tx) => processes.fieldsInUse(tx))).toEqual(fields);
});

async function firstSaveInProgress(orm: Orm, person: SecurityContext, transact: Transact) {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const run = screenRunProcess(orm, person, {
    transact,
    changes: [
      saveStep,
      { key: "wait", kind: "action", after: ["save"], action: { name: "test.wait", params: {} } },
    ],
    actions: {
      "test.wait": {
        params: z.object({}),
        run: () => {
          entered.resolve();
          return release.promise;
        },
      },
    },
  });
  const id = await run.openReview();
  const save = run.answer(id, 2, "save");
  await Promise.race([entered.promise, save]);
  return { service: run.service, id, save, release: release.resolve };
}
