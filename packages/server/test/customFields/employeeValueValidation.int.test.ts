import { employeeServices } from "@getbroccoli/api/testing";

import { ADMIN, EXAMPLE_FIELDS, expect, loadedExampleFields, test } from "#test/support";

test.for([
  {
    reason: "an unknown field",
    code: "unknown",
    fields: [{ fieldId: "example.unlisted", valueJson: 3 }],
  },
  {
    reason: "a number sent as text",
    code: "invalid",
    fields: [{ fieldId: "example.quota", valueJson: "12.5" }],
  },
  {
    reason: "a non-finite number",
    code: "invalid",
    fields: [{ fieldId: "example.quota", valueJson: Infinity }],
  },
  {
    reason: "a line break in text",
    code: "invalid",
    fields: [{ fieldId: "example.badgeName", valueJson: "A\nB" }],
  },
  {
    reason: "a NUL in text",
    code: "invalid",
    fields: [{ fieldId: "example.badgeName", valueJson: "A\u0000B" }],
  },
  {
    reason: "an unpaired UTF-16 surrogate in text",
    code: "invalid",
    fields: [{ fieldId: "example.badgeName", valueJson: "a\uD800b" }],
  },
  {
    reason: "an impossible date",
    code: "invalid",
    fields: [{ fieldId: "example.renewalDate", valueJson: "2026-02-29" }],
  },
  {
    reason: "a repeated field",
    code: "invalid",
    fields: [
      { fieldId: "example.territory", valueJson: "north" },
      { fieldId: "example.territory", valueJson: "south" },
    ],
  },
  {
    reason: "text longer than 1000 characters",
    code: "too_long",
    fields: [{ fieldId: "example.badgeName", valueJson: "A".repeat(1001) }],
  },
  {
    reason: "blank text",
    code: "required",
    fields: [{ fieldId: "example.badgeName", valueJson: "  " }],
  },
  {
    reason: "an unknown option",
    code: "not_found",
    fields: [{ fieldId: "example.territory", valueJson: "nowhere" }],
  },
  {
    reason: "an inactive option",
    code: "not_found",
    fields: [{ fieldId: "example.territory", valueJson: "west" }],
  },
  {
    reason: "a missing employee",
    code: "not_found",
    fields: [
      { fieldId: "example.accountOwner", valueJson: "00000000-0000-4000-8000-000000000001" },
    ],
  },
])(
  "refuses $reason without saving the employee or a history line",
  async ({ code, fields }, { orm, seed }) => {
    const { id } = await seed.employee({ jobTitle: "Engineer" });
    const customFields = await loadedExampleFields(orm);
    const employees = employeeServices(orm, { customFields });

    await expect(
      employees.updateEmployee(ADMIN, {
        id,
        jobTitle: "Lead",
        fields: [{ fieldId: "example.remote", valueJson: true }, ...fields],
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: fields[0]!.fieldId, code }],
    });

    expect(await employees.readEmployee(ADMIN, id)).toMatchObject({ jobTitle: "Engineer" });
    const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
    expect(values.map(({ value }) => value)).toEqual(
      EXAMPLE_FIELDS.filter((field) => field.on === "Employee").map(() => null),
    );
    expect((await employees.readEmployeeHistory(ADMIN, id, {})).edges).toEqual([]);
  },
);

test("returns a validation error for every refused field", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const result = employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [
      { fieldId: "example.quota", valueJson: false },
      { fieldId: "example.badgeName", valueJson: "" },
      { fieldId: "example.territory", valueJson: "west" },
    ],
  });

  await expect(result).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: expect.arrayContaining([
      { field: "example.quota", code: "invalid" },
      { field: "example.badgeName", code: "required" },
      { field: "example.territory", code: "not_found" },
    ]) as unknown,
  });
});

test("hides an inactive field and restores its value when reactivated", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const original = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields: original }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.quota", valueJson: 0 }],
  });
  const inactive = await loadedExampleFields(
    orm,
    EXAMPLE_FIELDS.map((field) => ({ ...field, active: field.id !== "example.quota" })),
  );

  expect(
    (await inactive.readValues(ADMIN, "employee", [id])).get(id)!.map(({ field }) => field.id),
  ).not.toContain("example.quota");
  await expect(
    employeeServices(orm, { customFields: inactive }).updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId: "example.quota", valueJson: 15 }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "example.quota", code: "unknown" }],
  });

  const restored = await loadedExampleFields(orm);
  expect(
    (await restored.readValues(ADMIN, "employee", [id]))
      .get(id)!
      .find(({ field }) => field.id === "example.quota")?.value,
  ).toBe(0);
});
