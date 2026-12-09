import {
  createRecordHistoryReaderService,
  employeeRecordType,
  employeeServices,
  employeesHandle,
} from "@getbroccoli/api/testing";
import { queryCounter } from "@getbroccoli/sdk/testing";

import { ADMIN, EXAMPLE_FIELDS, expect, loadedExampleFields, signedIn, test } from "#test/support";

test("reads each custom value with its stored JSON type", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const owner = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const fields = [
    { fieldId: "example.badgeName", valueJson: "A".repeat(1000) },
    { fieldId: "example.quota", valueJson: 12.5 },
    { fieldId: "example.remote", valueJson: false },
    { fieldId: "example.territory", valueJson: "north" },
    { fieldId: "example.renewalDate", valueJson: "2028-02-29" },
    { fieldId: "example.accountOwner", valueJson: owner.id },
  ];

  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, { id, fields });

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.map(({ field, value }) => [field.id, value])).toEqual([
    ["example.territory", "north"],
    ["example.quota", 12.5],
    ["example.renewalDate", "2028-02-29"],
    ["example.remote", false],
    ["example.accountOwner", owner.id],
    ["example.badgeName", "A".repeat(1000)],
  ]);
});

test("omits raw custom fields from the employees that modules read and list", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  const employees = employeesHandle(orm);

  const found = await employees.read(ADMIN, [id]);
  const page = await employees.list(ADMIN, { first: 1 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([id]);
  expect(Object.keys(found.get(id)!)).not.toContain("fields");
  expect(Object.keys(page.edges[0]!.node)).not.toContain("fields");
});

test("keeps the saved quota and its history when valueJson is omitted", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  const saved = await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.quota", valueJson: 12.5 }],
  });

  const update = await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.quota" }],
  });

  expect(update.historyLine).toBeNull();
  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.find(({ field }) => field.id === "example.quota")?.value).toBe(12.5);
  const history = await employees.readEmployeeHistory(ADMIN, id, {});
  expect(history.edges.map(({ node }) => node.id)).toEqual([saved.historyLine!.id]);
});

test("clears every kind of custom value with null and keeps its former value in history", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const owner = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  const fields = [
    { fieldId: "example.territory", valueJson: "south" },
    { fieldId: "example.quota", valueJson: 12.5 },
    { fieldId: "example.renewalDate", valueJson: "2028-02-29" },
    { fieldId: "example.remote", valueJson: false },
    { fieldId: "example.accountOwner", valueJson: owner.id },
    { fieldId: "example.badgeName", valueJson: "Kit" },
  ];
  await employees.updateEmployee(ADMIN, { id, fields });

  const { historyLine } = await employees.updateEmployee(ADMIN, {
    id,
    fields: fields.map(({ fieldId }) => ({ fieldId, valueJson: null })),
  });

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.map(({ field, value }) => [field.id, value])).toEqual(
    fields.map(({ fieldId }) => [fieldId, null]),
  );
  expect(historyLine?.changes).toEqual([
    {
      field: "fields.example.territory",
      oldValue: "south",
      newValue: null,
      oldLabel: "South",
      newLabel: null,
    },
    { field: "fields.example.quota", oldValue: "12.5", newValue: null },
    { field: "fields.example.renewalDate", oldValue: "2028-02-29", newValue: null },
    { field: "fields.example.remote", oldValue: "false", newValue: null },
    {
      field: "fields.example.accountOwner",
      oldValue: owner.id,
      oldLabel: "Avery Stone",
      newValue: null,
      newLabel: null,
    },
    { field: "fields.example.badgeName", oldValue: "Kit", newValue: null },
  ]);
});

test("records built-in changes first and only changed custom fields in position order on one line", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee({ jobTitle: "Engineer" });
  const owner = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });

  await employees.updateEmployee(ADMIN, {
    id,
    jobTitle: "Lead",
    fields: [
      { fieldId: "example.accountOwner", valueJson: owner.id },
      { fieldId: "example.remote", valueJson: true },
      { fieldId: "example.quota", valueJson: 120000 },
      { fieldId: "example.territory", valueJson: "north" },
      { fieldId: "example.badgeName", valueJson: null },
    ],
  });

  const { edges } = await employees.readEmployeeHistory(ADMIN, id, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
  });
  expect(edges[0]!.node.changes).toEqual([
    { field: "jobTitle", oldValue: "Engineer", newValue: "Lead" },
    {
      field: "fields.example.territory",
      oldValue: null,
      newValue: "north",
      oldLabel: null,
      newLabel: "North",
    },
    { field: "fields.example.quota", oldValue: null, newValue: "120000" },
    { field: "fields.example.remote", oldValue: null, newValue: "true" },
    {
      field: "fields.example.accountOwner",
      oldValue: null,
      newValue: owner.id,
      oldLabel: null,
      newLabel: "Avery Stone",
    },
  ]);
});

test("keeps an inactive option's value and label until it is cleared", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const before = await loadedExampleFields(
    orm,
    EXAMPLE_FIELDS.map((field) =>
      field.options
        ? { ...field, options: field.options.map((option) => ({ ...option, active: true })) }
        : field,
    ),
  );
  await employeeServices(orm, { customFields: before }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "west" }],
  });
  const customFields = await loadedExampleFields(orm);

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values[0]?.value).toBe("west");
  expect(values[0]?.field.options).toContainEqual({
    id: "west",
    label: "West",
    position: 30,
    active: false,
  });
  const { historyLine } = await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: null }],
  });
  expect(historyLine?.changes).toEqual([
    {
      field: "fields.example.territory",
      oldValue: "west",
      oldLabel: "West",
      newValue: null,
      newLabel: null,
    },
  ]);
});

test("refuses an employee changing their own territory without saving their name", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee({ firstName: "Avery" });
  const ctx = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: id });
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });

  await expect(
    employees.updateEmployee(ctx, {
      id,
      firstName: "Kit",
      fields: [{ fieldId: "example.territory", valueJson: "south" }],
    }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "example.territory", code: "not_allowed" }],
  });

  expect(await employees.readEmployee(ADMIN, id)).toMatchObject({ firstName: "Avery" });
  expect((await employees.readEmployeeHistory(ADMIN, id, {})).edges).toEqual([]);
});

test("hides a sensitive field from an admin and refuses edits to it", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const salary = { ...EXAMPLE_FIELDS[1]!, id: "example.salaryBand", sensitive: true };
  const customFields = await loadedExampleFields(orm, [...EXAMPLE_FIELDS, salary]);
  const employees = employeeServices(orm, { customFields });

  await expect(
    employees.updateEmployee(ADMIN, { id, fields: [{ fieldId: salary.id, valueJson: 42 }] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: salary.id, code: "not_allowed" }],
  });

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.map(({ field }) => field.id)).toEqual(employeeFields.map((field) => field.id));
  expect((await employees.readEmployeeHistory(ADMIN, id, {})).edges).toEqual([]);
});

test("lists only active non-sensitive custom fields among an admin's editable fields", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm, [
    ...EXAMPLE_FIELDS,
    { ...EXAMPLE_FIELDS[1]!, id: "example.salaryBand", sensitive: true },
    { ...EXAMPLE_FIELDS[1]!, id: "example.previousQuota", active: false },
  ]);
  const reader = createRecordHistoryReaderService(
    orm,
    customFields.addTo({ employee: employeeRecordType(orm) }),
  );

  const access = (await reader.readAccess(ADMIN, "employee", [id])).get(id)!;

  expect(access.editableFields).toContain("jobTitle");
  expect(access.editableFields.filter((field) => field.startsWith("example.")).sort()).toEqual(
    employeeFields.map((field) => field.id).sort(),
  );
});

test("reads custom fields in one query for one employee or a hundred", async ({ orm, seed }) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const counter = queryCounter(orm);
  const customFields = await loadedExampleFields(counter.orm);

  const one = await counter.count(() =>
    customFields.readValues(ADMIN, "employee", ids.slice(0, 1)),
  );
  const hundred = await counter.count(() => customFields.readValues(ADMIN, "employee", ids));

  expect(one.queries).toBe(1);
  expect(hundred.queries).toBe(one.queries);
  expect(one.result.get(ids[0]!)).toHaveLength(employeeFields.length);
  expect(hundred.result).toEqual(new Map(ids.map((id) => [id, one.result.get(ids[0]!)])));
});

test("returns custom values only for employees the caller can read", async ({ orm, seed }) => {
  const caller = await seed.employee();
  const other = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: caller.id,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });
  const customFields = await loadedExampleFields(orm);

  const values = await customFields.readValues(ctx, "employee", [caller.id, other.id]);

  expect(values.get(caller.id)).toHaveLength(employeeFields.length);
  expect(values.get(other.id) ?? []).toEqual([]);
});

test.for([
  { sent: "absent", input: {} },
  { sent: "null", input: { fields: null } },
])(
  "preserves a saved custom value when fields is $sent on a built-in edit",
  async ({ input }, { orm, seed }) => {
    const { id } = await seed.employee();
    const customFields = await loadedExampleFields(orm);
    const employees = employeeServices(orm, { customFields });
    await employees.updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId: "example.quota", valueJson: 35 }],
    });

    const { historyLine } = await employees.updateEmployee(ADMIN, {
      id,
      jobTitle: "Lead",
      ...input,
    });

    expect(historyLine?.changes.map((change) => change.field)).toEqual(["jobTitle"]);
    const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
    expect(values.find(({ field }) => field.id === "example.quota")?.value).toBe(35);
  },
);

const employeeFields = EXAMPLE_FIELDS.filter((field) => field.on === "Employee");
