import {
  employeeServices,
  eventProcess,
  processService,
  seedProcess,
} from "@getbroccoli/api/testing";

import {
  ADMIN,
  accountOwner,
  accountOwnerProcess,
  calendarDate,
  EXAMPLE_FIELDS,
  exampleProcessFields,
  expect,
  loadedExampleFields,
  renewalTrigger,
  SYSTEM,
  test,
} from "#test/support";

test("offers processes ordinary employee date and person fields alongside built-in dates", async ({
  orm,
}) => {
  const { recordTypes } = await exampleProcessFields(orm, [
    ...EXAMPLE_FIELDS,
    sensitiveDate,
    sensitiveOwner,
  ]);
  const processes = recordTypes.employee!.processes!;

  expect.soft(processes.dateFields).toEqual(["startDate", renewalTrigger.dateField]);
  expect(processes.employeeFields).toEqual([accountOwner.field]);
});

test.for([
  {
    use: "its date trigger",
    fieldId: renewalTrigger.dateField,
    key: "renewal",
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  },
  {
    use: "its task assignee",
    fieldId: accountOwner.field,
    key: "follow_up",
    definition: accountOwnerProcess(),
  },
])(
  "refuses to make a field sensitive while a published process uses it as $use",
  async ({ fieldId, key, definition }, { orm }) => {
    await loadedExampleFields(orm);
    await seedProcess(orm, { key, definition, turnedOn: false });

    await expect(loadedExampleFields(orm, makeSensitive(fieldId))).rejects.toMatchObject({
      name: "CustomFieldDefinitionsRefused",
      moduleId: "example",
      fieldId,
      message: `Module example: custom field ${fieldId} is sensitive, so process ${key} cannot use it.`,
    });
  },
);

test("refuses a process date lookup on a sensitive employee date field", async ({
  orm,
  transact,
}) => {
  const field = renewalTrigger.dateField;
  const { recordTypes } = await exampleProcessFields(orm, makeSensitive(field));
  const day = calendarDate("2027-01-02");

  await expect(
    transact((tx) =>
      recordTypes.employee!.processes!.findByDateBetween!(tx, { field, from: day, until: day }),
    ),
  ).rejects.toThrow();
});

test("leaves a sensitive employee person field out of a process lookup", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const field = accountOwner.field;
  const { recordTypes } = await exampleProcessFields(orm, makeSensitive(field));

  const people = await transact((tx) =>
    recordTypes.employee!.processes!.readEmployees!(tx, id, [field]),
  );

  expect(people).not.toBeNull();
  expect(Object.keys(people!)).not.toContain(field);
});

test("starts a renewal run on an ordinary date while a sensitive date field is declared", async ({
  orm,
  seed,
}) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm, [
    ...EXAMPLE_FIELDS,
    sensitiveDate,
  ]);
  const { key } = await seedProcess(orm, {
    key: "renewal",
    turnedOn: false,
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  });
  const today = () => calendarDate("2026-12-03");
  const processes = processService(orm, { today, recordTypes });
  await processes.turnOn(ADMIN, key);
  const due = await seed.employee();
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: due.id,
    fields: [{ fieldId: renewalTrigger.dateField, valueJson: "2027-01-02" }],
  });

  expect(await processes.startDueRuns(SYSTEM, today())).toMatchObject({ runsStarted: 1 });
  expect(await processes.listRuns(ADMIN, key)).toMatchObject([
    { subjectEmployeeId: due.id, startDay: today(), startCause: "started_on_record_date" },
  ]);
});

const sensitiveDate = {
  ...EXAMPLE_FIELDS.find(({ id }) => id === renewalTrigger.dateField)!,
  id: "example.privateRenewalDate",
  sensitive: true,
};
const sensitiveOwner = {
  ...EXAMPLE_FIELDS.find(({ id }) => id === accountOwner.field)!,
  id: "example.privateOwner",
  sensitive: true,
};

function makeSensitive(fieldId: string) {
  return EXAMPLE_FIELDS.map((field) =>
    field.id === fieldId ? { ...field, sensitive: true } : field,
  );
}
