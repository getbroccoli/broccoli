import { sql } from "drizzle-orm";
import { customFieldsService, employeeServices } from "@getbroccoli/api/testing";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";

import {
  ADMIN,
  EXAMPLE_FIELDS,
  EXAMPLE_SALARY,
  expect,
  loadedExampleFields,
  salaryServices,
  test,
} from "#test/support";

const extra: CustomFieldDeclaration = {
  id: "example.grade",
  on: "Employee",
  type: "text",
  label: "Grade",
  position: 0,
};

test.for([
  {
    change: "changing a field's type",
    fields: EXAMPLE_FIELDS.map((field) =>
      field.id === "example.quota" ? { ...field, type: "text" as const } : field,
    ),
    message:
      "Module example: custom field example.quota cannot change its type from number to text.",
  },
  {
    change: "removing a running module's field",
    fields: EXAMPLE_FIELDS.filter((field) => field.id !== "example.badgeName"),
    message:
      "Module example: custom field example.badgeName cannot be removed; mark it inactive instead.",
  },
  {
    change: "removing an option",
    fields: EXAMPLE_FIELDS.map((field) =>
      field.id === "example.territory"
        ? { ...field, options: field.options!.filter((option) => option.id !== "south") }
        : field,
    ),
    message:
      "Module example: custom field example.territory cannot remove option south; mark it inactive instead.",
  },
])(
  "refuses $change and keeps the previous definitions and values",
  async ({ fields, message }, { orm, seed }) => {
    const { id } = await seed.employee();
    const original = await loadedExampleFields(orm);
    await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId: "example.territory", valueJson: "south" }],
    });

    await expect(loadedExampleFields(orm, [extra, ...fields])).rejects.toMatchObject({
      name: "CustomFieldDefinitionsRefused",
      message,
    });

    const restored = await loadedExampleFields(orm);
    const values = (await restored.readValues(ADMIN, "employee", [id])).get(id)!;
    expect(values.map(({ field }) => field.id)).toEqual(
      EXAMPLE_FIELDS.filter((field) => field.on === "Employee").map((field) => field.id),
    );
    expect(values[0]?.value).toBe("south");
  },
);

test("refuses to move a stored Task field to Employee", async ({ orm }) => {
  const quota = {
    id: "example.quota",
    on: "Task",
    type: "number",
    label: "Quota",
    position: 20,
    active: true,
    sensitive: false,
    inList: false,
    options: [],
  };
  await orm.execute(sql`insert into custom_field_definitions (field_id, module_id, record_type, definition)
    values ('example.quota', 'example', 'task', ${JSON.stringify(quota)}::jsonb)`);

  await expect(loadedExampleFields(orm)).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    message: "Module example: custom field example.quota cannot move from Task to Employee.",
  });
  expect((await orm.execute(sql`select definition from custom_field_definitions`)).rows).toEqual([
    { definition: quota },
  ]);
});

test("refuses to expose a sensitive field while an employee holds a value", async ({
  orm,
  seed,
}) => {
  const salary = { ...extra, id: "example.salaryBand", label: "Salary band" };
  const sensitive = [...EXAMPLE_FIELDS, { ...salary, sensitive: true }];
  const { id } = await seed.employee();
  const original = await loadedExampleFields(orm, [...EXAMPLE_FIELDS, salary]);
  await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
    id,
    fields: [
      { fieldId: salary.id, valueJson: "B" },
      { fieldId: "example.quota", valueJson: 120000 },
    ],
  });
  await loadedExampleFields(orm, sensitive);

  await expect(loadedExampleFields(orm, [extra, ...EXAMPLE_FIELDS, salary])).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    message:
      "Module example: custom field example.salaryBand cannot stop being sensitive while records or their history hold values.",
  });

  const restored = await loadedExampleFields(orm, sensitive);
  const values = (await restored.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.map(({ field }) => field.id)).not.toContain(salary.id);
  expect(values.find(({ field }) => field.id === "example.quota")?.value).toBe(120000);
  expect(
    (
      await orm.execute(
        sql`select fields ->> 'example.salaryBand' as band from employees where id = ${id}`,
      )
    ).rows,
  ).toEqual([{ band: "B" }]);
});

test("refuses to make a sensitive field ordinary when only history holds its value", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: null }],
  });
  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.find(({ field }) => field.id === "example.territory")?.value).toBeNull();
  await loadedExampleFields(orm, sensitiveTerritory);

  await expect(loadedExampleFields(orm)).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    message:
      "Module example: custom field example.territory cannot stop being sensitive while records or their history hold values.",
  });
});

test("refuses to make a sensitive field ordinary while a history reason it guards remains", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { employees, writer } = await salaryServices(orm);
  await employees.updateEmployee(writer, {
    id,
    jobTitle: "Director",
    fields: [{ fieldId: EXAMPLE_SALARY.id, valueJson: null }],
    changeReason: "Salary stays as agreed",
  });

  await expect(
    loadedExampleFields(orm, [...EXAMPLE_FIELDS, { ...EXAMPLE_SALARY, sensitive: false }]),
  ).rejects.toMatchObject({
    name: "CustomFieldDefinitionsRefused",
    message:
      "Module example: custom field example.salary cannot stop being sensitive while records or their history hold values.",
  });
});

test("allows a never-used sensitive field to become ordinary", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  await loadedExampleFields(orm, sensitiveTerritory);

  const ordinary = await loadedExampleFields(orm);

  const values = (await ordinary.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.find(({ field }) => field.id === "example.territory")).toMatchObject({
    field: { sensitive: false },
    value: null,
  });
});

test("loads new fields and option changes on restart while preserving a saved choice", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const original = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  const east = { id: "east", label: "East", position: 40 };
  const revised = EXAMPLE_FIELDS.map((field) =>
    field.id === "example.territory"
      ? {
          ...field,
          label: "Sales region",
          position: 25,
          inList: true,
          options: [
            ...field.options!.map((option) => ({ ...option, active: option.id !== "north" })),
            east,
          ],
        }
      : field,
  );

  const restarted = await loadedExampleFields(orm, [...revised, extra]);

  const values = (await restarted.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.slice(0, 3)).toMatchObject([
    { field: { id: extra.id }, value: null },
    { field: { id: "example.quota" }, value: null },
    {
      field: {
        id: "example.territory",
        label: "Sales region",
        position: 25,
        inList: true,
        options: [
          { id: "north", active: false },
          { id: "south", active: true },
          { id: "west", active: true },
          { ...east, active: true },
        ],
      },
      value: "north",
    },
  ]);
});

test("keeps a module's values until it returns to the build", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const original = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.quota", valueJson: 12.5 }],
  });

  const absent = customFieldsService(orm, []);
  await absent.load();
  expect((await absent.readValues(ADMIN, "employee", [id])).get(id) ?? []).toEqual([]);
  await expect(
    employeeServices(orm, { customFields: absent }).updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId: "example.quota", valueJson: 0 }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "example.quota", code: "unknown" }],
  });

  const returned = await loadedExampleFields(orm);
  expect((await returned.readValues(ADMIN, "employee", [id])).get(id)).toContainEqual(
    expect.objectContaining({
      field: expect.objectContaining({ id: "example.quota" }) as unknown,
      value: 12.5,
    }),
  );
});

test("serves declarations only after they have loaded", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const fields = customFieldsService(orm, [{ id: "example", fields: EXAMPLE_FIELDS }]);

  expect((await fields.readValues(ADMIN, "employee", [id])).get(id) ?? []).toEqual([]);
  await fields.load();
  expect((await fields.readValues(ADMIN, "employee", [id])).get(id)).toHaveLength(
    EXAMPLE_FIELDS.filter((field) => field.on === "Employee").length,
  );
});

test("orders fields with the same position by module and field id", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const fields = customFieldsService(orm, [
    { id: "sales", fields: [{ ...extra, id: "sales.region" }] },
    { id: "example", fields: [{ ...extra, id: "example.zone" }, extra] },
  ]);
  await fields.load();

  const values = (await fields.readValues(ADMIN, "employee", [id])).get(id)!;

  expect(values.map(({ field }) => field.id)).toEqual([
    "example.grade",
    "example.zone",
    "sales.region",
  ]);
});

const sensitiveTerritory = EXAMPLE_FIELDS.map((field) =>
  field.id === "example.territory" ? { ...field, sensitive: true } : field,
);
