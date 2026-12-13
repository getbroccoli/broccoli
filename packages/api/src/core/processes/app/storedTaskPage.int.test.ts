import type { ManualProcessDeclaration } from "@getbroccoli/sdk/processes";

import { pageTaskVisitRepository, processRepository } from "../db";
import {
  createStep,
  dispatch,
  EXAMPLE_RECORD,
  recordHistory,
  expect,
  screenRunPerson,
  selectionTask,
  screenRunProcess,
  saveStep,
  test,
} from "#test/support";

test.for(["read", "answer"] as const)(
  "a changed declaration refuses a task page %s",
  async (operation, { orm, seed }) => {
    const starter = await screenRunPerson(orm, seed);
    const page = {
      kind: "page",
      key: "review",
      page: "review",
      results: ["finish"],
      assignee: { kind: "subject" },
    } as const;
    const process = { ...dispatch, subject: { recordType: "example" }, steps: [page] };
    const original = screenRunProcess(orm, starter, { processes: [process] });
    const { nextTaskId } = await original.startMove(starter.user!.employeeId);
    expect(nextTaskId).toBeTruthy();
    const revised = { ...process, steps: [{ ...page, results: ["finish", "stop"] }] };
    const { service } = screenRunProcess(orm, starter, { processes: [revised] });
    if (operation === "read") expect(await service.readTaskPage(starter, nextTaskId!)).toBeNull();
    else
      await expect(
        service.submitTaskPageResult(starter, {
          taskId: nextTaskId!,
          visit: 1,
          result: "finish",
          state: {},
        }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: "This process has changed since this page was given.",
      });
  },
);

test("a stored run cannot resume against a changed declaration", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const original = screenRunProcess(orm, starter);
  const id = await original.openReview();
  await original.answer(id, 2, "save");
  const input = { moduleId: "example", processKey: "dispatch", id };
  const same = screenRunProcess(orm, starter);
  expect(await same.service.resumeScreenRun(starter, input)).toMatchObject({ screenRun: { id } });

  const revised = { ...saveStep, action: { name: "test.note", params: { note: "Revised" } } };
  const rebuilt = screenRunProcess(orm, starter, { changes: [revised] });
  await expect(rebuilt.service.resumeScreenRun(starter, input)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such screen run.",
  });
});

test("a stored run resumes with the new menu icon", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const menu = { label: "Dispatch", position: 10 };
  const process = {
    ...dispatch,
    trigger: { ...dispatch.trigger, menu },
    subject: { recordType: "example" },
    steps: [
      { kind: "page", key: "review", page: "review", results: ["save"] },
      createStep,
      { kind: "page", key: "follow", page: "review", after: ["save"], results: ["finish"] },
    ],
  } satisfies ManualProcessDeclaration;
  const original = screenRunProcess(orm, starter, { processes: [process] });
  const { id } = await original.start();
  await original.answer(id, 1, "save");

  const revised = {
    ...process,
    trigger: { ...process.trigger, menu: { ...menu, icon: "kanban" } },
  } satisfies ManualProcessDeclaration;
  const { service } = screenRunProcess(orm, starter, { processes: [revised] });
  const resumed = await service.resumeScreenRun(starter, {
    moduleId: "example",
    processKey: process.key,
    id,
  });
  expect(resumed.screenRun).toMatchObject({
    id,
    process: { menu: { icon: "kanban" } },
    page: { stepKey: "follow" },
  });
});

test("a task page cannot open after only its value binding changes", async ({ orm, seed }) => {
  const run = await selectionTask(orm, seed);
  expect(await run.withForm().service.readTaskPage(run.starter, run.taskId)).toBeNull();
});

test("a task page cannot be answered after only its value binding changes", async ({
  orm,
  seed,
}) => {
  const run = await selectionTask(orm, seed);
  await expect(
    run.withForm().service.submitTaskPageResult(run.starter, {
      taskId: run.taskId,
      visit: 3,
      result: "next",
      state: { form: { manager: run.subject } },
    }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This process has changed since this page was given.",
  });
});

test("a stored run cannot resume after only its value binding changes", async ({ orm, seed }) => {
  const run = await selectionTask(orm, seed);
  await expect(
    run.withForm().service.resumeScreenRun(run.starter, {
      id: run.id,
      moduleId: "example",
      processKey: "dispatch",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND", message: "There is no such screen run." });
});

test("history uses the stored selection binding after its page changes to a form", async ({
  orm,
  seed,
}) => {
  const run = await selectionTask(orm, seed);
  expect((await run.withForm().read(run.id))?.visits).toMatchObject([
    { stepKey: "pick", values: { person: run.subject } },
    { stepKey: "review", values: { person: null } },
    { stepKey: "returned", values: {} },
  ]);
});

test("a page-only binding change creates a new process version", async ({ orm, seed }) => {
  const run = await selectionTask(orm, seed);
  const changed = run.withForm();
  const next = await changed.start(run.subject);
  await changed.answer(next.id, 1, "next", { form: { manager: run.subject } });
  const runs = processRepository(orm);
  const oldRun = await runs.findRun(run.id);
  const newRun = await runs.findRun(next.id);
  expect(newRun?.processId).toBe(oldRun!.processId);
  expect(newRun!.processVersionId).not.toBe(oldRun!.processVersionId);
});

test("submits a month from a task page", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const process = {
    ...dispatch,
    subject: { recordType: "example" },
    steps: [
      {
        kind: "page",
        key: "review",
        page: "review",
        results: ["save"],
        assignee: { kind: "subject" },
        values: { month: "/report/month", optionalMonth: "/report/optionalMonth" },
      },
      {
        ...saveStep,
        action: { name: "test.note", params: { note: { $step: "review.values.month" } } },
      },
    ],
  } as const;
  const run = screenRunProcess(orm, starter, { processes: [process], pages: [monthTaskPage] });
  const { nextTaskId } = await run.startMove(starter.user!.employeeId);

  await run.service.submitTaskPageResult(starter, {
    taskId: nextTaskId!,
    visit: 1,
    result: "save",
    state: { report: { month: "2026-12", optionalMonth: "" } },
  });

  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges[0]?.node.changes,
  ).toMatchObject([{ newValue: "2026-12" }]);
  const runId = await pageTaskVisitRepository(orm).findRunOfTask(nextTaskId!);
  expect(await run.read(runId!)).toMatchObject({
    visits: [{ stepKey: "review", values: { optionalMonth: null } }, { stepKey: "save" }],
  });
});

const monthTaskPage = {
  id: "review",
  title: "Report",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Report" }, children: ["form", "save"] },
      form: {
        type: "InputForm",
        props: {
          state: { $bindState: "/report" },
          inputs: [
            { name: "month", label: "Month", kind: "month", required: true },
            { name: "optionalMonth", label: "Comparison month", kind: "month" },
          ],
        },
      },
      save: {
        type: "Button",
        props: { label: "Save", variant: "primary" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
    },
  },
};
