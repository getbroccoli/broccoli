import {
  ADMIN,
  SYSTEM,
  calendarDate,
  expect,
  processService,
  screenRunPerson,
  screenRunProcess,
  test,
} from "#test/support";
import { processRepository } from "../db";
import { WELCOME_NEW_STARTER } from "../domain";

test("finishes a stored run on a terminal page result", async ({ orm, seed }) => {
  const run = screenRunProcess(orm, await screenRunPerson(orm, seed));
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  expect(await run.answer(id, 4, "finish")).toEqual({ endedScreenRunId: id, screenRun: null });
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
