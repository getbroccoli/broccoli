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

test("asks the person to retry when twenty saves are pending", async ({ orm, seed, transact }) => {
  const person = await screenRunPerson(orm, seed);
  const release = Promise.withResolvers<void>();
  let entered: (() => void) | undefined;
  const run = screenRunProcess(orm, person, {
    transact: async (work) => {
      if (!entered) return transact(work);
      entered();
      entered = undefined;
      await release.promise;
      throw new Error("Pending test transaction released");
    },
  });
  const saves: Promise<unknown>[] = [];
  try {
    for (let i = 0; i < 20; i++) {
      const id = await run.openReview(null, null);
      const waiting = Promise.withResolvers<void>();
      entered = waiting.resolve;
      const save = run.answer(id, 2, "save");
      saves.push(save);
      await Promise.race([waiting.promise, save]);
    }
    const id = await run.openReview(null, null);
    await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Too many saves are still going: try again shortly.",
    });
  } finally {
    release.resolve();
    await Promise.allSettled(saves);
  }
});
