import { onTestFinished } from "vitest";
import { sql } from "drizzle-orm";
import {
  afterCommitProcess,
  employeeRecordType,
  employeeServices,
  eventProcess,
  processService,
  seedProcess,
  seedSecondProcessVersion,
  transactWithProcesses,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  accountOwner,
  accountOwnerProcess,
  calendarDate,
  createJobRunner,
  createLogger,
  exampleProcessFields,
  EXAMPLE_FIELDS,
  expect,
  loadedExampleFields,
  notifyAccountOwner,
  renewalTrigger,
  signedIn,
  taskService,
  test,
} from "#test/support";

test.for([
  {
    use: "its date trigger",
    fieldId: renewalTrigger.dateField,
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  },
  {
    use: "a nested assignee fallback",
    fieldId: accountOwner.field,
    definition: withOwnerFallback(),
  },
  {
    use: "a notify recipient",
    fieldId: accountOwner.field,
    definition: { ...eventProcess("employees.added"), steps: [notifyAccountOwner] },
  },
])(
  "keeps a field active while a published process uses it as $use",
  async ({ fieldId, definition }, { orm, seed }) => {
    const { id } = await seed.employee();
    const original = await loadedExampleFields(orm);
    const value = fieldId === renewalTrigger.dateField ? "2027-01-02" : (await seed.employee()).id;
    await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId, valueJson: value }],
    });
    const { key } = await seedProcess(orm, { key: "follow_up", definition, turnedOn: false });
    const before = await storedDefinitions(orm);

    await expect(loadedExampleFields(orm, deactivate(fieldId))).rejects.toMatchObject({
      name: "CustomFieldDefinitionsRefused",
      moduleId: "example",
      fieldId,
      message: `Module example: custom field ${fieldId} must stay active while process ${key} uses it.`,
    });

    expect(await storedDefinitions(orm)).toEqual(before);
    const restored = await loadedExampleFields(orm);
    const values = (await restored.readValues(ADMIN, "employee", [id])).get(id)!;
    expect(values.find(({ field }) => field.id === fieldId)?.value).toBe(value);
  },
);

test("names the published process when its assignee field declaration is removed", async ({
  orm,
}) => {
  await loadedExampleFields(orm);
  const { key } = await seedProcess(orm, { key: "follow_up", definition: accountOwnerProcess() });
  const declarations = EXAMPLE_FIELDS.filter((field) => field.id !== accountOwner.field);

  await expect(loadedExampleFields(orm, declarations)).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    moduleId: "example",
    fieldId: accountOwner.field,
    message: `Module example: custom field ${accountOwner.field} must stay active while process ${key} uses it.`,
  });
});

test("keeps a field active when only the version of a run in progress uses it", async ({
  orm,
  seed,
}) => {
  const { recordTypes } = await exampleProcessFields(orm);
  const employee = await seed.employee();
  const process = await seedProcess(orm, { key: "follow_up", definition: withOwnerFallback() });
  const started = await processService(orm, { recordTypes }).startRun(ADMIN, {
    processKey: process.key,
    recordId: employee.id,
  });
  expect(started.run.status).toBe("in_progress");
  await seedSecondProcessVersion(orm, {
    processId: process.id,
    definition: eventProcess("employees.added"),
  });

  await expect(loadedExampleFields(orm, deactivate(accountOwner.field))).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    moduleId: "example",
    fieldId: accountOwner.field,
    message: `Module example: custom field ${accountOwner.field} must stay active while process ${process.key} uses it.`,
  });
});

test("keeps a field active while a queued start still needs its process version", async ({
  orm,
  seed,
  databaseUrl,
}) => {
  const { recordTypes } = await exampleProcessFields(orm);
  const employee = await seed.employee();
  const definition = afterCommitProcess("employees.added");
  definition.steps[0]!.task.assignee = accountOwner;
  const process = await seedProcess(orm, { key: "follow_up", definition });
  const runner = createJobRunner(databaseUrl, createLogger("silent"));
  onTestFinished(() => runner.stop());
  await runner.start([]);
  // Create the queue without a worker so the first version's start stays pending.
  await orm.execute(
    sql`select pgboss.create_queue('processes.startRunsAfterCommit', '{"policy":"standard"}')`,
  );
  const transact = transactWithProcesses(orm, {
    today: () => calendarDate("2026-12-03"),
    recordTypes,
    jobs: runner.queue,
  });
  await transact((tx) => {
    tx.publish("employees.added", { employeeIds: [employee.id] });
    return Promise.resolve();
  });
  await seedSecondProcessVersion(orm, {
    processId: process.id,
    definition: eventProcess("employees.added"),
  });

  await expect(loadedExampleFields(orm, deactivate(accountOwner.field))).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    fieldId: accountOwner.field,
    message: `Module example: custom field ${accountOwner.field} must stay active while process ${process.key} uses it.`,
  });
});

test("refuses a published process date field that no module declares", async ({ orm }) => {
  const { key } = await seedProcess(orm, {
    key: "renewal",
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  });
  const fieldId = renewalTrigger.dateField;
  const declarations = EXAMPLE_FIELDS.filter((field) => field.id !== fieldId);

  await expect(loadedExampleFields(orm, declarations)).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    moduleId: "example",
    fieldId,
    message: `Module example: custom field ${fieldId} is used by process ${key} but no module declares it.`,
  });
});

test("refuses an Employee renewal process when its date field is declared on Task", async ({
  orm,
}) => {
  const { key } = await seedProcess(orm, {
    key: "renewal",
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  });
  const fieldId = renewalTrigger.dateField;
  const declarations = EXAMPLE_FIELDS.map((field) =>
    field.id === fieldId ? { ...field, on: "Task" as const } : field,
  );

  await expect(loadedExampleFields(orm, declarations)).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    fieldId,
    moduleId: "example",
    message: `Module example: custom field ${fieldId} is used by process ${key} on employee, which does not offer it.`,
  });
});

test("reads a finished run and its step title after its assignee field is retired", async ({
  orm,
  seed,
}) => {
  const { recordTypes } = await exampleProcessFields(orm);
  const employee = await seed.employee();
  const definition = withOwnerFallback();
  definition.steps[0]!.task.title = "Review the account";
  const process = await seedProcess(orm, { key: "review", definition });
  const today = () => calendarDate("2026-12-03");
  const transact = transactWithProcesses(orm, { today, recordTypes });
  const processes = processService(orm, { today, recordTypes, transact });
  const started = await processes.startRun(ADMIN, {
    processKey: process.key,
    recordId: employee.id,
  });
  const assignee = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] });
  await taskService(orm, { transact }).markDone(assignee, started.steps[0]!.task!.id);
  const nextVersion = eventProcess("employees.added");
  nextVersion.steps[0]!.key = "follow_up_after_review";
  await seedSecondProcessVersion(orm, { processId: process.id, definition: nextVersion });
  const fields = await loadedExampleFields(orm, deactivate(accountOwner.field));
  const restarted = processService(orm, {
    today,
    recordTypes: fields.addTo({ employee: employeeRecordType(orm) }),
  });

  const history = await restarted.readRun(ADMIN, started.run.id);

  expect(history).toMatchObject({
    run: { id: started.run.id, status: "finished" },
    steps: [{ title: "Review the account" }],
  });
});

test("deactivates an unused field while a process uses another field", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  await loadedExampleFields(orm);
  await seedProcess(orm, { key: "follow_up", definition: withOwnerFallback() });

  const loaded = await loadedExampleFields(orm, deactivate(renewalTrigger.dateField));

  const values = (await loaded.readValues(ADMIN, "employee", [id])).get(id)!;
  const ids = values.map(({ field }) => field.id);
  expect(ids).not.toContain(renewalTrigger.dateField);
  expect(ids).toContain(accountOwner.field);
});

test("deactivates a field that only another action's params mention", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  await loadedExampleFields(orm);
  await seedProcess(orm, {
    key: "follow_up",
    definition: {
      ...eventProcess("employees.added"),
      steps: [
        {
          key: "review",
          kind: "action",
          action: { name: "example.review", params: { owner: accountOwner } },
        },
      ],
    },
  });

  const loaded = await loadedExampleFields(orm, deactivate(accountOwner.field));

  const values = (await loaded.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.map(({ field }) => field.id)).not.toContain(accountOwner.field);
});

function deactivate(id: string) {
  return EXAMPLE_FIELDS.map((field) => (field.id === id ? { ...field, active: false } : field));
}

function withOwnerFallback() {
  const definition = eventProcess("employees.added");
  definition.steps[0]!.task.assignee = { kind: "subject", otherwise: accountOwner };
  return definition;
}

async function storedDefinitions(orm: Orm) {
  return (await orm.execute(sql`select definition from custom_field_definitions order by field_id`))
    .rows;
}
