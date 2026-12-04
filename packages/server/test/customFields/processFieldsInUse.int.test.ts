import { sql } from "drizzle-orm";
import {
  employeeServices,
  eventProcess,
  processService,
  seedProcess,
  seedSecondProcessVersion,
} from "@broccoli/api/testing";
import type { Orm } from "@broccoli/sdk/db";

import {
  ADMIN,
  accountOwner,
  exampleProcessFields,
  EXAMPLE_FIELDS,
  expect,
  loadedExampleFields,
  notifyAccountOwner,
  renewalTrigger,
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
