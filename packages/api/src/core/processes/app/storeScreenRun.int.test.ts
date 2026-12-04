import { z } from "zod";
import {
  ADMIN,
  EXAMPLE_RECORD,
  expect,
  createStep,
  dispatch,
  saveStep,
  screenRunPerson,
  screenRunProcess,
  recordHistory,
  signedIn,
  taskService,
  test,
} from "#test/support";
import { processRepository } from "../db";

test("browses page steps without storing a run", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person, { changes: [] });
  const id = await run.openReview();
  expect(await run.answer(id, 2, "back")).toMatchObject({
    screenRun: { page: { visit: 3, stepKey: "pick" } },
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("stores the run with every visit so far when the first action runs", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "back");
  await run.answer(id, 3, "open", { picked: person.user!.employeeId });
  await run.answer(id, 4, "save");

  expect(await run.read(id)).toMatchObject({
    id,
    process: { id: "example/dispatch" },
    status: "in_progress",
    visits: [
      { visit: 1, stepKey: "pick", result: "open", values: { person: person.user!.employeeId } },
      { visit: 2, stepKey: "review", result: "back", values: {} },
      { visit: 3, stepKey: "pick", result: "open", values: { person: person.user!.employeeId } },
      { visit: 4, stepKey: "review", result: "save", values: {} },
      { visit: 5, stepKey: "save", result: null, values: {} },
      { visit: 6, stepKey: "pick", result: null, values: {} },
    ],
  });
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    startCause: "started_by_person",
    startedByEmployeeId: person.user!.employeeId,
    startedByUserId: person.user!.userId,
    recordType: "employee",
    recordId: person.user!.employeeId,
  });
});

test("writes history as the person with the exact action visit as cause", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "save");

  const { edges } = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(edges).toMatchObject([
    {
      node: {
        author: { kind: "SIGNED_IN_USER", id: person.user!.userId },
        cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/3` },
        changes: [{ newValue: person.user!.employeeId }],
      },
    },
  ]);
});

test("stores a later page-only result and the newly opened visit", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  await run.answer(id, 4, "open", { picked: person.user!.employeeId });

  expect((await run.read(id))!.visits.slice(3)).toEqual([
    { visit: 4, stepKey: "pick", result: "open", values: { person: person.user!.employeeId } },
    { visit: 5, stepKey: "review", result: null, values: {} },
  ]);
});

test("keeps the first created task as the subject of the live and resumed page", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const changes = [createStep, { ...createStep, key: "another", after: ["save"] }];
  const run = screenRunProcess(orm, person, { changes });
  const id = await run.openReview();
  const next = await run.answer(id, 2, "save");
  const visits = (await run.read(id))!.visits;
  const first = visits[2]!.values.recordId;
  const { needsYou } = await taskService(orm).listMyTasks(person);
  expect(needsYou.map(({ id }) => id)).toContain(first);
  expect(visits[3]!.values.recordId).not.toBe(first);
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    recordType: "task",
    recordId: first,
  });
  expect(next.screenRun?.page.stateJson).toMatchObject({ run: { subject: first } });
  const rebuilt = screenRunProcess(orm, person, { changes });
  const resumed = await rebuilt.service.resumeScreenRun(person, {
    moduleId: "example",
    processKey: dispatch.key,
    id,
  });
  expect(resumed.screenRun?.page.stateJson).toMatchObject({ run: { subject: first } });
});

test("the holder sees the action-created task as the subject of the handed-off page", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const holder = signedIn(orm, { employeeId: employee.id, profiles: ["OWNER"] });
  const run = screenRunProcess(orm, holder, {
    processes: [
      {
        ...dispatch,
        subject: { recordType: "example" },
        steps: [
          { kind: "page", key: "review", page: "review", results: ["save"] },
          createStep,
          {
            kind: "page",
            key: "follow",
            page: "review",
            after: ["save"],
            results: ["finish"],
            assignee: { kind: "workspace_owner" },
          },
        ],
      },
    ],
  });
  const { id } = await run.start();
  const { nextTaskId } = await run.answer(id, 1, "save");
  const { needsYou } = await taskService(orm).listMyTasks(holder);
  const subject = needsYou.find((task) => task.type === "test_to_do");
  expect(subject).toBeDefined();
  expect(await run.service.readTaskPage(holder, nextTaskId!)).toMatchObject({
    page: { stepKey: "follow", stateJson: { run: { subject: subject!.id } } },
  });
});

test("passes the created record id to the next action while keeping the linked subject", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const linkedId = person.user!.employeeId!;
  const run = screenRunProcess(orm, person, {
    changes: [
      createStep,
      {
        ...saveStep,
        key: "note",
        after: ["save"],
        action: { name: "test.note", params: { note: { $step: "save.values.recordId" } } },
      },
    ],
  });
  const id = await run.openReview(linkedId);
  const next = await run.answer(id, 2, "save");
  const [created] = (await taskService(orm).listMyTasks(person)).needsYou;
  expect(next.screenRun?.page.stateJson).toMatchObject({
    run: { subject: linkedId },
    steps: { save: { values: { recordId: created!.id } } },
  });
  expect((await run.read(id))!.visits[2]!.values).toEqual({ recordId: created!.id });
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    recordType: "example",
    recordId: linkedId,
  });
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([{ node: { changes: [{ newValue: created!.id }] } }]);
});

test("keeps the starter's user as subject when they have no employee", async ({ orm, seed }) => {
  const person = await seed.owner();
  const run = screenRunProcess(orm, person, {
    changes: [
      { ...saveStep, action: { name: "test.note", params: { note: { $run: "subject" } } } },
    ],
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    recordType: "user",
    recordId: person.user!.userId,
    startedByUserId: person.user!.userId,
    startedByEmployeeId: null,
  });
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([{ node: { changes: [{ newValue: person.user!.userId }] } }]);
});

test("refuses an unreadable selection used by an action and leaves the run unstored", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const other = await seed.employee();
  const run = screenRunProcess(orm, person, {
    changes: [{ ...saveStep, after: [{ step: "pick", when: { result: "change" } }] }],
  });
  const { id } = await run.start();
  await expect(run.answer(id, 1, "change", { picked: other.id })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "A value is not an id of its record type.",
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("refuses resolved params outside the action schema and leaves the run unstored", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person, {
    actions: {
      "test.note": { params: z.object({ note: z.string() }), run: () => Promise.resolve() },
    },
  });
  const id = await run.openReview(null, null);
  await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The page's values do not fit the step's action.",
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("lets an admin read the run and hides it from another employee", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const other = signedIn(orm, { employeeId: (await seed.employee()).id, profiles: ["EMPLOYEE"] });
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  expect(await run.service.readManualProcessRun(ADMIN, id)).toBeNull();
  await run.answer(id, 2, "save");
  expect(await run.service.readManualProcessRun(other, id)).toBeNull();
  expect(await run.service.readManualProcessRun(ADMIN, id)).toMatchObject({
    id,
    status: "in_progress",
  });
});
