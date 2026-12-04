import { sql } from "@broccoli/sdk/db";
import {
  assignedPageProcess,
  selectionTask,
  dispatch,
  taskService,
  createEventBus,
  createLogger,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  screenRunPerson,
  screenRunProcess,
  signedIn,
  test,
  transactor,
} from "#test/support";

const alreadyAnswered = { code: "CONFLICT", message: "This page has already been answered." };

test("the holder sees the assigned page with unreadable earlier selections cleared", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const { taskId } = await run.handOff();
  expect(await run.service.readTaskPage(run.manager, taskId)).toMatchObject({
    taskId,
    process: { id: "example/dispatch" },
    page: {
      visit: 3,
      stepKey: "approve",
      title: "Jobs today",
      specJson: { root: "page", elements: { list: { type: "RecordList" } } },
      stateJson: {
        run: { subject: run.subject },
        me: run.manager.user!.employeeId,
        steps: { pick: { values: { person: null } }, review: { values: {} } },
      },
    },
  });
});

test("the starter and another employee cannot open or answer the holder's page", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const other = await screenRunPerson(orm, seed, "other@example.com");
  const { taskId } = await run.handOff();
  for (const caller of [run.starter, other]) {
    expect(await run.service.readTaskPage(caller, taskId)).toBeNull();
    await expect(
      run.service.submitTaskPageResult(caller, { taskId, ...finish }),
    ).rejects.toMatchObject(notFound);
  }
  expect(await run.tasks.readTask(run.manager, taskId)).toMatchObject({ status: "to_do" });
});

test("answering finishes the task and run, recording the action as the assignee", async ({
  orm,
  seed,
}) => {
  const bus = createEventBus(createLogger("silent"));
  const events: unknown[] = [];
  bus.subscribe({
    "tasks.task_status_changed": (event) => {
      events.push(event);
      return Promise.resolve();
    },
  });
  const run = await assignedPageProcess(orm, seed, { transact: transactor(orm, bus) });
  const { id, taskId } = await run.handOff();
  const holder = run.manager.user!;
  expect(
    await run.service.submitTaskPageResult(run.manager, {
      taskId,
      ...finish,
      state: { picked: holder.employeeId },
    }),
  ).toEqual({ taskId, nextTaskId: null });
  expect(await run.tasks.readTask(run.manager, taskId)).toMatchObject({
    status: "done",
    doneByEmployeeId: holder.employeeId,
  });
  expect((await run.tasks.readTaskHistory(run.manager, taskId, {})).edges[0]?.node).toMatchObject({
    operation: "UPDATED",
    author: { id: holder.userId },
    changes: [{ field: "status", oldValue: "to_do", newValue: "done" }],
  });
  expect(events).toMatchObject([
    { taskId, from: "to_do", to: "done", byEmployeeId: holder.employeeId },
  ]);
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([
    {
      node: {
        author: { kind: "SIGNED_IN_USER", id: holder.userId },
        cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/4` },
        changes: [{ newValue: holder.employeeId }],
      },
    },
  ]);
  expect(await run.read(id)).toMatchObject({
    status: "finished",
    visits: [
      { stepKey: "pick", values: { person: run.subject } },
      { stepKey: "review" },
      { visit: 3, result: "finish", values: { person: null } },
      { visit: 4, stepKey: "save" },
    ],
  });
  expect(await run.service.readTaskPage(run.manager, taskId)).toBeNull();
});

test("answering a completed task a second time is a conflict", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed);
  const { taskId } = await run.handOff();
  await run.service.submitTaskPageResult(run.manager, { taskId, ...finish });
  await expect(
    run.service.submitTaskPageResult(run.manager, { taskId, ...finish }),
  ).rejects.toMatchObject(alreadyAnswered);
});

test.for([
  { name: "stale visit", input: { visit: 2 }, error: alreadyAnswered },
  {
    name: "result not offered",
    input: { result: "missing" },
    error: { code: "INVALID_INPUT", fieldErrors: [{ field: "result", code: "not_offered" }] },
  },
  {
    name: "invalid selected id",
    input: { state: { picked: "invalid" } },
    error: { code: "INVALID_INPUT", fieldErrors: [{ field: "stateJson", code: "invalid_value" }] },
  },
  {
    name: "next step without an assignee",
    input: { result: "delegate" },
    error: { code: "CONFLICT", message: "Nobody can take the next step." },
  },
])(
  "refusing $name leaves the task to do and its visit open",
  async ({ input, error }, { orm, seed }) => {
    const run = await assignedPageProcess(orm, seed);
    const { id, taskId } = await run.handOff();
    const before = await run.read(id);
    await expect(
      run.service.submitTaskPageResult(run.manager, { taskId, ...finish, ...input }),
    ).rejects.toMatchObject(error);
    expect(await run.read(id)).toEqual(before);
    expect(await run.tasks.readTask(run.manager, taskId)).toMatchObject({ status: "to_do" });
    expect(await run.service.readTaskPage(run.manager, taskId)).toMatchObject({
      page: { visit: 3 },
    });
  },
);

test("competing task answers run the action once", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed);
  const { taskId } = await run.handOff();
  const answer = () => run.service.submitTaskPageResult(run.manager, { taskId, ...finish });
  const results = await Promise.allSettled([answer(), answer()]);
  expect(results).toEqual(
    expect.arrayContaining([
      { status: "fulfilled", value: { taskId, nextTaskId: null } },
      { status: "rejected", reason: expect.objectContaining(alreadyAnswered) as unknown },
    ]),
  );
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toHaveLength(1);
});

test.for(["subjects_manager", "subject"] as const)(
  "returns an unassigned page to the starter after a task for $0",
  async (kind, { orm, seed }) => {
    const run = await assignedPageProcess(orm, seed, { assignee: { kind } });
    const { taskId } = await run.handOff();
    const caller = kind === "subject" ? run.starter : run.manager;
    const result = await run.service.submitTaskPageResult(caller, {
      taskId,
      ...finish,
      result: "return",
    });
    const { needsYou } = await run.tasks.listMyTasks(run.starter);
    expect(needsYou).toHaveLength(1);
    const nextId = needsYou[0]!.id;
    expect(nextId).not.toBe(taskId);
    expect(await run.service.readTaskPage(run.starter, nextId)).toMatchObject({
      page: { visit: 4, stepKey: "returned" },
    });
    expect(result).toEqual({ taskId, nextTaskId: kind === "subject" ? nextId : null });
  },
);

test("a task result leading to an assigned page gives it to that step's assignee", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const { taskId } = await run.handOff();
  expect(
    await run.service.submitTaskPageResult(run.manager, { taskId, ...finish, result: "delegate" }),
  ).toEqual({ taskId, nextTaskId: null });
  const caller = signedIn(orm, { employeeId: employee.id, profiles: ["OWNER"] });
  const { needsYou } = await run.tasks.listMyTasks(caller);
  expect(needsYou).toHaveLength(1);
  expect(await run.service.readTaskPage(caller, needsYou[0]!.id)).toMatchObject({
    page: { visit: 4, stepKey: "delegate", stateJson: { me: employee.id } },
  });
});

test("a task whose process is absent from the build has no page to open or answer", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const { taskId } = await run.handOff();
  const rebuilt = screenRunProcess(orm, run.manager, { processes: [] }).service;
  expect(await rebuilt.readTaskPage(run.manager, taskId)).toBeNull();
  await expect(
    rebuilt.submitTaskPageResult(run.manager, { taskId, ...finish }),
  ).rejects.toMatchObject(notFound);
});

test("an ordinary to-do has no task page to open or answer", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const task = await seed.task({
    assigneeEmployeeId: person.user!.employeeId!,
  });
  const { service } = screenRunProcess(orm, person);
  expect(await service.readTaskPage(person, task.id)).toBeNull();
  await expect(
    service.submitTaskPageResult(person, { taskId: task.id, ...finish }),
  ).rejects.toMatchObject(notFound);
});

test("the holder keeps a readable earlier selection", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed, { assignee: { kind: "subject" } });
  const { taskId } = await run.handOff();
  expect(await run.service.readTaskPage(run.starter, taskId)).toMatchObject({
    page: { stateJson: { steps: { pick: { values: { person: run.subject } } } } },
  });
});

test.for(["menu", "employee link"] as const)(
  "an employee process task preserves its subject when opened from the %s",
  async (source, { orm, seed }) => {
    const starter = await screenRunPerson(orm, seed);
    const holder = await screenRunPerson(orm, seed, "manager@example.com");
    await seed.manager(starter.user!.employeeId!, holder.user!.employeeId);
    const run = screenRunProcess(orm, starter, {
      processes: [
        {
          ...dispatch,
          subject: { recordType: "employee" },
          steps: [
            { kind: "page", key: "pick", page: "review", results: ["send"] },
            {
              kind: "page",
              key: "review",
              page: "review",
              after: ["pick"],
              assignee: { kind: "subjects_manager" },
              results: ["finish"],
            },
          ],
        },
      ],
    });
    const recordId = source === "menu" ? null : starter.user!.employeeId;
    const { id } = await run.start(recordId);
    await run.answer(id, 1, "send");
    const [task] = (await taskService(orm).listMyTasks(holder)).needsYou;
    expect(await run.service.readTaskPage(holder, task!.id)).toMatchObject({
      page: { stateJson: { run: { subject: recordId } } },
    });
  },
);

test("run history keeps the starter's readable selection and clears the holder's private selection", async ({
  orm,
  seed,
}) => {
  const run = await selectionTask(orm, seed);
  expect((await run.original.read(run.id))?.visits).toMatchObject([
    { stepKey: "pick", values: { person: run.subject } },
    { stepKey: "review", values: { person: null } },
    { stepKey: "returned", values: {} },
  ]);
});

test("run history clears every visit's values for a version without saved bindings", async ({
  orm,
  seed,
}) => {
  const run = await selectionTask(orm, seed);
  await orm.execute(
    sql`update process_versions set value_bindings = null where id = (select process_version_id from process_runs where id = ${run.id})`,
  );
  expect((await run.original.read(run.id))?.visits.map((visit) => visit.values)).toEqual([
    {},
    {},
    {},
  ]);
});

const finish = { visit: 3, result: "finish", state: { picked: null } };
const notFound = { code: "NOT_FOUND", message: "No task has this id." };
