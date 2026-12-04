import { PrincipalSecurityContext } from "@broccoli/sdk/security";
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
    process: { id: "example/request" },
    page: { visit: 1, stepKey: "request", title: "Request" },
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
  const { id } = await manualProcesses.startScreenRun(visitor(), start);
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
  const { id } = await manualProcesses.startScreenRun(ctx, start);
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

test("finishes the run with the public visitor as its starter", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = await manualProcesses.startScreenRun(ctx, start);
  expect(await manualProcesses.submitScreenRunResult(ctx, answer(id))).toEqual({
    screenRun: null,
    endedScreenRunId: id,
  });
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    startCause: "started_by_public_visitor",
    startedByPublicVisitorId: "visitor-1",
    startedByUserId: null,
    status: "finished",
  });
});

test("records the visitor as author and the action visit as cause", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const ctx = visitor();
  const { id } = await manualProcesses.startScreenRun(ctx, start);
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
  const { id } = await manualProcesses.startScreenRun(ctx, start);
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
  const { id } = await manualProcesses.startScreenRun(visitor(), start);
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("evicts the oldest of 1001 open runs of the same public process", async ({ orm }) => {
  const { manualProcesses } = publicProcessFixture(orm);
  const first = visitor("first");
  const { id } = await manualProcesses.startScreenRun(first, start);
  for (let i = 1; i <= 1000; i++) {
    await manualProcesses.startScreenRun(visitor(String(i)), start);
  }
  await expect(manualProcesses.submitScreenRunResult(first, answer(id))).rejects.toMatchObject(
    noRun,
  );
});

const start = { moduleId: "example", processKey: "request", recordId: null };
const noProcess = { code: "NOT_FOUND", message: "There is no such process." };
const noRun = { code: "NOT_FOUND", message: "There is no such screen run." };

function visitor(visitorId = "visitor-1", processKey = "request") {
  return PrincipalSecurityContext.publicVisitor({ visitorId, processId: `example/${processKey}` });
}

function answer(screenRunId: string) {
  return { screenRunId, visit: 1, result: "send", state: { request: requestValues } };
}
