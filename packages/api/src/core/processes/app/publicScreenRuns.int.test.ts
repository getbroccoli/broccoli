import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  EMPLOYEE,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  publicProcessFixture,
  requestValues,
  test,
} from "#test/support";
import { processRepository } from "../db";

test("opens the visitor's public process at its first page", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  expect(await manualProcesses.startScreenRun(visitor(), start)).toMatchObject({
    screenRun: {
      process: { id: "example/request" },
      page: { visit: 1, stepKey: "request", title: "Request" },
    },
  });
});

test.for([
  { reason: "in-app-only process", scope: "internal", processKey: "internal", recordId: null },
  { reason: "different public process", scope: "request", processKey: "shared", recordId: null },
  { reason: "unknown process", scope: "unknown", processKey: "unknown", recordId: null },
  { reason: "link with a record", scope: "request", processKey: "request", recordId: "example-1" },
])("hides a $reason from the visitor", async ({ scope, processKey, recordId }, { orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  await expect(
    manualProcesses.startScreenRun(visitor("visitor-1", scope), { ...start, processKey, recordId }),
  ).rejects.toMatchObject(noProcess);
});

test("hides a public-only process from a signed-in employee opening its link", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  await expect(manualProcesses.startScreenRun(EMPLOYEE, start)).rejects.toMatchObject(noProcess);
});

test("lists the processes with in-app visibility for a signed-in employee", ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  expect(
    manualProcesses
      .listManualProcesses(EMPLOYEE)
      .map(({ key }) => key)
      .sort(),
  ).toEqual(["internal", "shared"]);
});

test("hides a run from another visitor who gives a result", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const { id } = (await manualProcesses.startScreenRun(visitor(), start)).screenRun!;
  await expect(
    manualProcesses.submitScreenRunResult(visitor("visitor-2"), answer(id)),
  ).rejects.toMatchObject(noRun);
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test.for([
  { reason: "non-string name", field: "name", value: 42 },
  { reason: "empty required name", field: "name", value: "" },
  { reason: "201-character name", field: "name", value: "x".repeat(201) },
  {
    reason: "255-character email",
    field: "email",
    value: "a".repeat(64) + "@" + "b".repeat(63) + "." + "c".repeat(63) + "." + "d".repeat(62),
  },
  { reason: "4001-character details", field: "details", value: "x".repeat(4001) },
])("refuses a $reason without storing a run or history", async ({ field, value }, { orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = (await manualProcesses.startScreenRun(ctx, start)).screenRun!;
  const result = { ...answer(id), state: { request: { ...requestValues, [field]: value } } };
  await expect(manualProcesses.submitScreenRunResult(ctx, result)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "INVALID_INPUT",
    message: "A value does not fit its input.",
    fieldErrors: [{ field: "stateJson", code: "invalid_value" }],
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
  expect((await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual([]);
});

test("asks a visitor to retry the same answer while its save is pending", async ({
  orm,
  transact,
}) => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { manualProcesses } = publicProcessFixture(orm, {
    transact: async (work) => {
      entered.resolve();
      await release.promise;
      return transact(work);
    },
  });
  const ctx = visitor();
  const { id } = (await manualProcesses.startScreenRun(ctx, start)).screenRun!;
  const submit = () => manualProcesses.submitScreenRunResult(ctx, answer(id));
  const save = submit();
  try {
    await expect(Promise.race([entered.promise, save])).resolves.toBeUndefined();
    await expect(submit()).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Your last answer is still being saved: try again shortly.",
    });
  } finally {
    release.resolve();
    await save;
  }
});

test("finishes the run with the public visitor as its starter", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = (await manualProcesses.startScreenRun(ctx, start)).screenRun!;
  expect(await manualProcesses.submitScreenRunResult(ctx, answer(id))).toEqual({
    screenRun: null,
    endedScreenRunId: id,
    nextTaskId: null,
  });
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    startCause: "started_by_public_visitor",
    startedByPublicVisitorId: "visitor-1",
    startedByUserId: null,
    status: "finished",
  });
});

test("shows the visitor the page after a create action without reading the created record", async ({
  orm,
}) => {
  const { manualProcesses, recordReads } = publicProcessFixture(orm);
  const ctx = visitor("visitor-1", "follow-up");
  const { screenRun } = await manualProcesses.startScreenRun(ctx, followUp);

  const move = await manualProcesses.submitScreenRunResult(ctx, answer(screenRun!.id));

  expect.soft(move.screenRun?.page).toMatchObject({
    visit: 3,
    stepKey: "thanks",
    stateJson: { run: { subject: null } },
  });
  const state = move.screenRun!.page.stateJson as { steps: unknown };
  expect(state.steps).toEqual({ request: { values: requestValues } });
  expect(recordReads()).toBe(0);
});

test("stores the create action's visit of a visitor's run", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor("visitor-1", "follow-up");
  const { id } = (await manualProcesses.startScreenRun(ctx, followUp)).screenRun!;

  await manualProcesses.submitScreenRunResult(ctx, answer(id));

  expect(await processRepository(orm).findRun(id)).toMatchObject({
    recordType: "example",
    recordId: "example-2",
  });
  expect(await manualProcesses.readManualProcessRun(ADMIN, id)).toMatchObject({
    visits: [
      { visit: 1, stepKey: "request", result: "send", values: requestValues },
      { visit: 2, stepKey: "create", values: { recordId: "example-2" } },
      { visit: 3, stepKey: "thanks", result: null },
    ],
  });
});

test("records the visitor as author and the action visit as cause", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = (await manualProcesses.startScreenRun(ctx, start)).screenRun!;
  await manualProcesses.submitScreenRunResult(ctx, answer(id));
  expect(
    (await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges,
  ).toMatchObject([
    {
      node: {
        author: { kind: "PUBLIC_VISITOR", id: "visitor-1" },
        cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/2` },
        changes: [{ newValue: requestValues.name }],
      },
    },
  ]);
});

test("shows the stored visits to an admin and hides them from the visitor", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = (await manualProcesses.startScreenRun(ctx, start)).screenRun!;
  await manualProcesses.submitScreenRunResult(ctx, answer(id));
  expect(await manualProcesses.readManualProcessRun(ctx, id)).toBeNull();
  expect(await manualProcesses.readManualProcessRun(ADMIN, id)).toMatchObject({
    id,
    visits: [
      { visit: 1, stepKey: "request", result: "send", values: requestValues },
      { visit: 2, stepKey: "save" },
    ],
  });
});

test("leaves an unanswered public form out of stored runs", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const { id } = (await manualProcesses.startScreenRun(visitor(), start)).screenRun!;
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("evicts the oldest of 1001 open runs of the same public process", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const first = visitor("first");
  const { id } = (await manualProcesses.startScreenRun(first, start)).screenRun!;
  for (let i = 1; i <= 1000; i++) {
    await manualProcesses.startScreenRun(visitor(String(i)), start);
  }
  await expect(manualProcesses.submitScreenRunResult(first, answer(id))).rejects.toMatchObject(
    noRun,
  );
});

test("keeps a stored visitor run when newer starts fill its process's open runs", async ({
  orm,
}) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const first = visitor("first", "follow-up");
  const { id } = (await manualProcesses.startScreenRun(first, followUp)).screenRun!;
  await manualProcesses.submitScreenRunResult(first, answer(id));

  for (let i = 1; i <= 1000; i++) {
    await manualProcesses.startScreenRun(visitor(String(i), "follow-up"), followUp);
  }

  expect(await processRepository(orm).findRun(id)).toMatchObject({
    status: "in_progress",
  });
  expect(
    await manualProcesses.submitScreenRunResult(first, {
      screenRunId: id,
      visit: 3,
      result: "done",
      state: {},
    }),
  ).toMatchObject({ endedScreenRunId: id });
});

const start = { moduleId: "example", processKey: "request", recordId: null };
const followUp = { ...start, processKey: "follow-up" };
const noProcess = { code: "NOT_FOUND", message: "There is no such process." };
const noRun = { code: "NOT_FOUND", message: "There is no such screen run." };

function visitor(visitorId = "visitor-1", processKey = "request") {
  return PrincipalSecurityContext.publicVisitor({ visitorId, processId: `example/${processKey}` });
}

function answer(screenRunId: string) {
  return { screenRunId, visit: 1, result: "send", state: { request: requestValues } };
}
