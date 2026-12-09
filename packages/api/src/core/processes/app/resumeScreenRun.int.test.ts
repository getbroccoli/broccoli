import { sql } from "@getbroccoli/sdk/db";

import {
  assignedPageProcess,
  noEmployeeHandOff,
  dispatch,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  screenRunPerson,
  screenRunProcess,
  signedIn,
  taskService,
  test,
} from "#test/support";

test("returning a task to a starter without an employee commits the answer and opens a visit without a task", async ({
  orm,
  seed,
}) => {
  const run = await noEmployeeHandOff(orm, seed);
  expect(await run.returnPage()).toEqual({ taskId: run.taskId, nextTaskId: null });

  const { rows } = await orm.execute(sql`
    select visit, step_key, result, task_id from process_run_visits where run_id = ${run.id} order by visit
  `);
  expect(rows).toEqual([
    { visit: 1, step_key: "start", result: "send", task_id: null },
    { visit: 2, step_key: "pick", result: "return", task_id: run.taskId },
    { visit: 3, step_key: "create", result: null, task_id: null },
    { visit: 4, step_key: "returned", result: null, task_id: null },
  ]);
  expect(
    (await orm.execute(sql`select id, status from tasks where type = 'process_page_to_do'`)).rows,
  ).toEqual([{ id: run.taskId, status: "done" }]);
  expect((await taskService(orm).listMyTasks(run.holder)).needsYou).toMatchObject([
    { type: "test_to_do", title: "Follow up" },
  ]);
});

test("the unlinked starter resumes the returned page from storage and finishes it as its author", async ({
  orm,
  seed,
}) => {
  const run = await noEmployeeHandOff(orm, seed);
  await run.returnPage();
  const { needsYou } = await taskService(orm).listMyTasks(run.holder);
  const createdId = needsYou[0]!.id;
  const rebuilt = run.build();
  expect(await rebuilt.service.resumeScreenRun(run.starter, dispatchRun(run.id))).toMatchObject({
    screenRun: {
      id: run.id,
      process: { id: "example/dispatch" },
      page: {
        visit: 4,
        stepKey: "returned",
        title: "Review",
        specJson: { root: "back" },
        stateJson: {
          run: { subject: null },
          me: null,
          steps: {
            start: { values: {} },
            pick: { values: { person: null } },
            create: { values: { recordId: createdId } },
          },
        },
      },
    },
    waiting: false,
    nextTaskId: null,
    endedScreenRunId: null,
  });

  expect(await rebuilt.answer(run.id, 4, "finish")).toMatchObject({
    screenRun: null,
    endedScreenRunId: run.id,
  });
  expect(await rebuilt.read(run.id)).toMatchObject({
    status: "finished",
    visits: [
      { visit: 1 },
      { visit: 2 },
      { visit: 3 },
      { visit: 4, stepKey: "returned", result: "finish" },
      { visit: 5, stepKey: "finish" },
    ],
  });
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([
    {
      node: {
        author: { kind: "SIGNED_IN_USER", id: run.starter.user!.userId },
        cause: { kind: "PROCESS_RUN_STEP", ref: `${run.id}/5` },
      },
    },
  ]);
});

test("a returned selection stays hidden on both resumes and the next page", async ({
  orm,
  seed,
}) => {
  const run = await noEmployeeHandOff(orm, seed);
  await run.returnPage();
  const rebuilt = run.build();
  const hidden = { stateJson: { steps: { pick: { values: { person: null } } } } };
  const resume = () => rebuilt.service.resumeScreenRun(run.starter, dispatchRun(run.id));
  expect((await resume()).screenRun?.page).toMatchObject({ visit: 4, ...hidden });
  expect.soft((await resume()).screenRun?.page).toMatchObject({ visit: 4, ...hidden });
  expect((await rebuilt.answer(run.id, 4, "next")).screenRun?.page).toMatchObject({
    visit: 5,
    ...hidden,
  });
});

test("resuming a handed-off run after its declaration changes refuses the starter", async ({
  orm,
  seed,
}) => {
  const run = await noEmployeeHandOff(orm, seed);
  const input = dispatchRun(run.id);
  expect(await run.service.resumeScreenRun(run.starter, input)).toMatchObject({ waiting: true });
  const changed = {
    ...run.declaration,
    steps: run.declaration.steps.map((step) =>
      step.key === "next" ? { ...step, results: ["finish", "stop"] } : step,
    ),
  };
  const rebuilt = run.build(changed);
  await expect(rebuilt.service.resumeScreenRun(run.starter, input)).rejects.toMatchObject(notFound);
});

test("the starter waits while another person holds the page task", async ({ orm, seed }) => {
  const run = await noEmployeeHandOff(orm, seed);
  expect(await run.service.resumeScreenRun(run.starter, dispatchRun(run.id))).toEqual({
    screenRun: null,
    waiting: true,
    nextTaskId: null,
    endedScreenRunId: null,
  });
});

test("a starter waiting on their own task receives its id", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed, { assignee: { kind: "subject" } });
  const { id, taskId } = await run.handOff();
  expect(await run.service.resumeScreenRun(run.starter, dispatchRun(id))).toEqual({
    screenRun: null,
    waiting: true,
    nextTaskId: taskId,
    endedScreenRunId: null,
  });
});

test("the previous task holder cannot resume or answer the starter's returned page", async ({
  orm,
  seed,
}) => {
  const run = await noEmployeeHandOff(orm, seed);
  await run.returnPage();
  await expect(run.service.resumeScreenRun(run.holder, dispatchRun(run.id))).rejects.toMatchObject(
    notFound,
  );
  await run.service.resumeScreenRun(run.starter, dispatchRun(run.id));
  await expect(
    run.service.submitScreenRunResult(run.holder, {
      screenRunId: run.id,
      visit: 4,
      result: "finish",
      state: {},
    }),
  ).rejects.toMatchObject(notFound);
  expect(await run.read(run.id)).toMatchObject({
    status: "in_progress",
    visits: [{ visit: 1 }, { visit: 2 }, { visit: 3 }, { visit: 4, result: null }],
  });
});

test("resuming a live run returns its current page and selections", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, starter);
  const subject = starter.user!.employeeId;
  const { id, page } = await run.start(subject);
  expect(page.stateJson).toMatchObject({ run: { subject } });
  const { screenRun } = await run.answer(id, 1, "open", { picked: subject });
  expect(screenRun).toMatchObject({
    page: {
      visit: 2,
      stepKey: "review",
      stateJson: { run: { subject }, steps: { pick: { values: { person: subject } } } },
    },
  });
  expect(await run.service.resumeScreenRun(starter, dispatchRun(id))).toEqual({
    screenRun,
    waiting: false,
    nextTaskId: null,
    endedScreenRunId: null,
  });
  expect(await run.read(id)).toBeNull();
});

test.for(["readable", "revoked"] as const)(
  "a stored resume shows the linked subject according to the starter's current access (%s)",
  async (access, { orm, seed }) => {
    const { id: subject } = await seed.employee();
    const starter = signedIn(orm, { employeeId: subject, profiles: ["EMPLOYEE"] });
    const run = screenRunProcess(orm, starter);
    const id = await run.openReview(subject, null);
    await run.answer(id, 2, "save");

    const viewer =
      access === "readable" ? starter : signedIn(orm, { employeeId: subject, grants: [] });
    const rebuilt = screenRunProcess(orm, viewer);
    const resumed = await rebuilt.service.resumeScreenRun(viewer, dispatchRun(id));
    expect(resumed.screenRun?.page).toMatchObject({
      visit: 4,
      stepKey: "pick",
      stateJson: { run: { subject: access === "readable" ? subject : null } },
    });
  },
);

test.for(["finished", "cancelled"] as const)(
  "resuming a stored %s run returns its ended id",
  async (status, { orm, seed }) => {
    const starter = await screenRunPerson(orm, seed);
    const run = screenRunProcess(orm, starter);
    const id = await run.openReview();
    await run.answer(id, 2, "save");
    if (status === "finished") await run.answer(id, 4, "finish");
    else await run.service.closeScreenRun(starter, id);
    expect(await run.read(id)).toMatchObject({ status });
    expect(await run.service.resumeScreenRun(starter, dispatchRun(id))).toEqual({
      screenRun: null,
      waiting: false,
      nextTaskId: null,
      endedScreenRunId: id,
    });
  },
);

test.for(["00000000-0000-4000-8000-000000000001", "malformed"])(
  "refuses to resume the unknown id %s",
  async (id, { orm, seed }) => {
    const starter = await screenRunPerson(orm, seed);
    const { service } = screenRunProcess(orm, starter);
    await expect(service.resumeScreenRun(starter, dispatchRun(id))).rejects.toMatchObject(notFound);
  },
);

test.for([
  {
    processKey: "dispatch",
    error: { code: "UNAVAILABLE", message: "This page is still being saved: try again shortly." },
  },
  { processKey: "other", error: { code: "NOT_FOUND", message: "There is no such screen run." } },
])(
  "resuming a pending save as $processKey returns $error.code",
  async ({ processKey, error }, { orm, seed, transact }) => {
    const starter = await screenRunPerson(orm, seed);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const run = screenRunProcess(orm, starter, {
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
      await expect(
        run.service.resumeScreenRun(starter, { ...dispatchRun(id), processKey }),
      ).rejects.toMatchObject(error);
    } finally {
      release.resolve();
      await save;
    }
  },
);

test("resuming a run under another declared process is refused", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const process = {
    ...dispatch,
    subject: { recordType: "example" },
    steps: [{ kind: "page", key: "review", page: "review", results: ["finish"] } as const],
  };
  const run = screenRunProcess(orm, starter, {
    processes: [process, { ...process, key: "other" }],
  });
  const { id } = await run.start();
  expect(await run.service.resumeScreenRun(starter, dispatchRun(id))).toMatchObject({
    screenRun: { id },
  });
  await expect(
    run.service.resumeScreenRun(starter, { moduleId: "example", processKey: "other", id }),
  ).rejects.toMatchObject(notFound);
});

const notFound = {
  name: "ApplicationError",
  code: "NOT_FOUND",
  message: "There is no such screen run.",
};

function dispatchRun(id: string) {
  return { moduleId: "example", processKey: dispatch.key, id };
}
