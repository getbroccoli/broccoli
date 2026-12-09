import { ApplicationError } from "@getbroccoli/sdk";
import { z } from "zod";

import {
  createEventBus,
  createLogger,
  createStep,
  EXAMPLE_PAYLOAD,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  saveStep,
  screenRunPerson,
  screenRunProcess,
  taskService,
  test,
  testActions,
  transactor,
} from "#test/support";
import { processRepository } from "../db";

test("rolls back earlier writes and history and lets the person retry the same visit", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  let refuse = true;
  const run = screenRunProcess(orm, person, {
    changes: [
      saveStep,
      {
        ...saveStep,
        key: "task",
        after: ["save"],
        action: { name: "test.record_call", params: { note: "Follow up" } },
      },
      {
        ...saveStep,
        key: "confirm",
        after: ["task"],
        action: { name: "test.confirm", params: {} },
      },
    ],
    actions: {
      ...testActions(orm).actions,
      "test.confirm": {
        params: z.object({}),
        run: () => {
          if (refuse) throw new ApplicationError("FORBIDDEN", "The reviewer declined.");
          return Promise.resolve();
        },
      },
    },
  });
  const id = await run.openReview();
  await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "The reviewer declined.",
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
  expect(await run.read(id)).toBeNull();
  expect((await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual([]);
  expect((await taskService(orm).listMyTasks(person)).needsYou).toEqual([]);
  refuse = false;

  expect(await run.answer(id, 2, "save")).toMatchObject({
    screenRun: { page: { visit: 6, stepKey: "pick" } },
  });
  expect((await taskService(orm).listMyTasks(person)).needsYou).toMatchObject([
    { title: "Follow up" },
  ]);
  expect((await run.read(id))!.visits).toHaveLength(6);
});

test.for([
  { ending: "continuing", size: 128 * 1024, changes: [createStep] },
  {
    ending: "terminal",
    size: 128 * 1024 + 1,
    // The alternate action returns to pick, so no page follows the create action.
    changes: [
      createStep,
      { ...saveStep, key: "again", after: [{ step: "pick", when: { result: "change" } }] },
    ],
  },
] as const)(
  "refuses a save whose created id would make the $ending run too long, storing nothing",
  async ({ size, changes }, { orm, seed }) => {
    const person = await screenRunPerson(orm, seed);
    const recordId = "x".repeat(size);
    const run = screenRunProcess(orm, person, {
      changes,
      actions: {
        "test.create": {
          creates: "other_example",
          params: z.object({}),
          run: async (_, tx, { author, cause }) => {
            await recordHistory.append(author, tx, {
              recordType: "other_example",
              operation: "CREATED",
              cause,
              records: [{ ...EXAMPLE_RECORD, recordId }],
            });
            return { createdRecord: { recordType: "other_example", recordId } };
          },
        },
      },
    });
    const id = await run.openReview(null, person.user!.employeeId);
    const result = run.answer(id, 2, "save");

    await expect(result).rejects.toMatchObject({
      name: "ApplicationError",
      code: "CONFLICT",
      message: "This screen run is too long: open the process again.",
    });
    expect(await processRepository(orm).findRun(id)).toBeNull();
    expect(await run.read(id)).toBeNull();
    expect((await recordHistory.read(orm, "other_example", recordId, {})).edges).toEqual([]);
    expect(await run.answer(id, 2, "back")).toMatchObject({
      screenRun: { id, page: { visit: 3, stepKey: "pick" } },
    });
  },
);

test.for(["other_example", undefined] as const)(
  "rolls back an action returning an example record when it declares creates %s",
  async (creates, { orm, seed }) => {
    const person = await screenRunPerson(orm, seed);
    const run = screenRunProcess(orm, person, {
      changes: [createStep],
      actions: {
        "test.create": {
          creates,
          params: z.object({}),
          run: async (_, tx, { author, cause }) => {
            await recordHistory.append(author, tx, {
              recordType: "example",
              operation: "CREATED",
              cause,
              records: [EXAMPLE_RECORD],
            });
            return { createdRecord: { recordType: "example", recordId: EXAMPLE_RECORD.recordId } };
          },
        },
      },
    });
    const id = await run.openReview(person.user!.employeeId);
    await expect
      .soft(run.answer(id, 2, "save"))
      .rejects.toThrow(
        new Error(
          `Action test.create returned a example record, but declares that it creates ${creates ?? "none"}.`,
        ),
      );
    expect.soft(await processRepository(orm).findRun(id)).toBeNull();
    expect((await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual(
      [],
    );
  },
);

test("passes the record id created by a step named __proto__ to the next action", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const createdRecord = { recordType: "other_example", recordId: "created-id" } as const;
  const run = screenRunProcess(orm, person, {
    changes: [
      { ...createStep, key: "__proto__" },
      {
        ...saveStep,
        after: ["__proto__"],
        action: { name: "test.note", params: { note: { $step: "__proto__.values.recordId" } } },
      },
    ],
    actions: {
      "test.create": {
        creates: createdRecord.recordType,
        params: z.object({}),
        run: () => Promise.resolve({ createdRecord }),
      },
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");

  const { edges } = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(edges).toMatchObject([{ node: { changes: [{ newValue: createdRecord.recordId }] } }]);
});

test("runs the action once when two submissions answer the same visit", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  const results = await Promise.allSettled([run.answer(id, 2, "save"), run.answer(id, 2, "save")]);
  expect(results.find((result) => result.status === "fulfilled")).toMatchObject({
    value: { screenRun: { id } },
  });
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { code: "CONFLICT", message: "This page has already been answered." },
  });
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toHaveLength(1);
  expect((await run.read(id))!.visits).toHaveLength(4);
});

test("runs the action again with the latest page value and a new visit on a loop", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  await run.answer(id, 4, "open", { picked: null });
  await run.answer(id, 5, "save");
  const { edges } = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(edges).toMatchObject([
    { node: { cause: { ref: `${id}/6` }, changes: [{ newValue: null }] } },
    { node: { cause: { ref: `${id}/3` }, changes: [{ newValue: person.user!.employeeId }] } },
  ]);
});

test("delivers the action's event only after the run is committed", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const bus = createEventBus(createLogger("silent"));
  const observed: unknown[] = [];
  const run = screenRunProcess(orm, person, {
    transact: transactor(orm, bus),
    actions: {
      "test.note": {
        params: z.object({ note: z.string() }),
        run: (_, tx) => {
          tx.publish("example.happened", EXAMPLE_PAYLOAD);
          expect(observed).toEqual([]);
          return Promise.resolve();
        },
      },
    },
  });
  const id = await run.openReview();
  bus.subscribe({
    "example.happened": async (event) => {
      observed.push({ event, stored: (await processRepository(orm).findRun(id))?.id });
    },
  });

  await run.answer(id, 2, "save");
  expect(observed).toEqual([{ event: EXAMPLE_PAYLOAD, stored: id }]);
});
