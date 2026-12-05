import { assert } from "vitest";
import { z } from "zod";
import {
  boardStep,
  createLogger,
  createPeopleAdapter,
  dispatch,
  employeesHandle,
  expect,
  fleet,
  screenRunPerson,
  screenRunProcess,
  taskService,
  test,
} from "#test/support";
import { processRepository } from "../db";
import { checkManualProcesses } from "../domain";
import { createManualProcessService } from "./manualProcessService";

test.for(["terminal", "continuing"] as const)(
  "counts an empty action visit against a %s save's last remaining byte",
  async (ending, { orm, seed, transact }) => {
    const person = await screenRunPerson(orm, seed);
    const name = "x".repeat(128 * 1024 - 1 - JSON.stringify({ "": null }).length);
    const save = {
      kind: "action",
      key: "save",
      after: ["board"],
      action: { name: "test.save", params: {} },
    } as const;
    const board = {
      ...boardStep,
      after: ending === "terminal" ? [] : ["save"],
      values: { [name]: "/selected/jobId" },
    };
    const module = fleet({ processes: [{ ...dispatch, steps: [board, save] }] });
    const actions = { "test.save": { params: z.object({}), run: () => Promise.resolve() } };
    const employees = employeesHandle(orm);
    const service = createManualProcessService({
      orm,
      transact,
      actions,
      processes: checkManualProcesses([module], actions),
      employees,
      people: createPeopleAdapter({ employees }),
      tasks: taskService(orm, { transact }),
      triggeringEvents: {},
      logger: createLogger("silent"),
      recordTypes: () => module.recordTypes!,
    });
    const start = await service.startScreenRun(person, {
      moduleId: module.id,
      processKey: dispatch.key,
      recordId: null,
    });
    expect(start).toMatchObject({ endedScreenRunId: null, nextTaskId: null });
    assert.exists(start.screenRun);
    const { id } = start.screenRun;
    const result = service.submitScreenRunResult(person, {
      screenRunId: id,
      visit: 1,
      result: "open",
      state: { selected: { jobId: null } },
    });
    await expect
      .soft(result.then(({ screenRun }) => screenRun?.page.stepKey))
      .rejects.toMatchObject({
        code: "CONFLICT",
        message: "This screen run is too long: open the process again.",
      });
    expect(await processRepository(orm).findRun(id)).toBeNull();
  },
);

test("asks the person to retry an answer while its save is pending", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const run = screenRunProcess(orm, person, {
    transact: async (work) => {
      entered.resolve();
      await release.promise;
      return transact(work);
    },
  });
  const id = await run.openReview();
  const save = run.answer(id, 2, "save");
  try {
    await Promise.race([entered.promise, save]);
    await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Your last answer is still being saved: try again shortly.",
    });
  } finally {
    release.resolve();
    await save;
  }
});

test.for(["a screen run start", "a task answer", "an assigned start"] as const)(
  "asks the person to retry %s when twenty saves are pending",
  async (operation, { orm, seed, transact }) => {
    const person = await screenRunPerson(orm, seed);
    const subject = person.user!.employeeId!;
    await seed.manager(subject, (await seed.employee()).id);
    const release = Promise.withResolvers<void>();
    let entered: (() => void) | undefined;
    const review = { kind: "page", key: "review", page: "review", results: ["finish"] } as const;
    const process = { ...dispatch, subject: { recordType: "example" } };
    const run = screenRunProcess(orm, person, {
      processes: [
        {
          ...process,
          steps: [
            { ...review, key: "start", results: ["save", "send"] },
            {
              ...review,
              after: [{ step: "start", when: { result: "send" } }],
              assignee: { kind: "subject" },
            },
            {
              kind: "action",
              key: "save",
              after: [{ step: "start", when: { result: "save" } }],
              action: { name: "test.note", params: { note: "Saved" } },
            },
          ],
        },
        { ...process, key: "give", steps: [{ ...review, assignee: { kind: "subjects_manager" } }] },
      ],
      transact: async (work) => {
        if (!entered) return transact(work);
        entered();
        entered = undefined;
        await release.promise;
        throw new Error("Pending test transaction released");
      },
    });
    const initial = await run.start(subject);
    const { nextTaskId } = await run.answer(initial.id, 1, "send");
    assert.exists(nextTaskId);
    const saves: Promise<unknown>[] = [];
    try {
      for (let i = 0; i < 20; i++) {
        const { id } = await run.start();
        const waiting = Promise.withResolvers<void>();
        entered = waiting.resolve;
        const save = run.answer(id, 1, "save");
        saves.push(save);
        await Promise.race([waiting.promise, save]);
      }
      const refusal = {
        code: "UNAVAILABLE",
        message: "Too many saves are still going: try again shortly.",
      };
      if (operation === "an assigned start") {
        await expect(
          run.service.startScreenRun(person, {
            moduleId: "example",
            processKey: "give",
            recordId: subject,
          }),
        ).rejects.toMatchObject(refusal);
      } else if (operation === "a task answer") {
        await expect(
          run.service.submitTaskPageResult(person, {
            taskId: nextTaskId,
            visit: 2,
            result: "finish",
            state: {},
          }),
        ).rejects.toMatchObject(refusal);
      } else {
        await expect(run.start()).rejects.toMatchObject(refusal);
      }
    } finally {
      release.resolve();
      await Promise.allSettled(saves);
    }
  },
);
