import {
  activeOptions,
  ADMIN,
  employeesWithFields,
  expect,
  fieldValues,
  ids,
  invalidInput,
  invalidValues,
  restrictedFields,
  setValue,
  test,
} from "#test/support";

test.for(fieldValues)(
  "finds only people holding the exact $fieldId value",
  async ({ fieldId, match, other }, { orm, seed }) => {
    const employees = await employeesWithFields(orm);
    const holder = await seed.employee();
    const otherHolder = await seed.employee();
    await seed.employee();
    const equalsJson = match ?? holder.id;
    await setValue(employees, holder.id, fieldId, equalsJson);
    await setValue(employees, otherHolder.id, fieldId, other ?? otherHolder.id);

    const page = await employees.listEmployees(ADMIN, {
      filter: { fields: [{ field: fieldId, equalsJson }] },
    });

    expect(ids(page)).toEqual([holder.id]);
  },
);

test.for(fieldValues)(
  "distinguishes a held $fieldId value from an empty one",
  async ({ fieldId, match }, { orm, seed }) => {
    const employees = await employeesWithFields(orm);
    const holder = await seed.employee();
    const empty = await seed.employee();
    await setValue(employees, holder.id, fieldId, match ?? holder.id);

    const withValue = await employees.listEmployees(ADMIN, {
      filter: { fields: [{ field: fieldId, isEmpty: false }] },
    });
    const withoutValue = await employees.listEmployees(ADMIN, {
      filter: { fields: [{ field: fieldId, isEmpty: true }] },
    });

    expect(ids(withValue)).toEqual([holder.id]);
    expect(ids(withoutValue)).toEqual([empty.id]);
  },
);

test("lists people with a quota within both inclusive bounds", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const lower = await seed.employee({ firstName: "Ada" });
  const upper = await seed.employee({ firstName: "Ben" });
  const below = await seed.employee();
  const above = await seed.employee();
  await seed.employee();
  await setValue(employees, lower.id, "example.quota", 2);
  await setValue(employees, upper.id, "example.quota", 7);
  await setValue(employees, below.id, "example.quota", 1);
  await setValue(employees, above.id, "example.quota", 8);

  const page = await employees.listEmployees(ADMIN, {
    filter: { fields: [{ field: "example.quota", fromJson: 2, toJson: 7 }] },
  });

  expect(ids(page)).toEqual([lower.id, upper.id]);
});

test("lists people holding a selected territory, including an inactive option", async ({
  orm,
  seed,
}) => {
  const west = await seed.employee({ firstName: "Ada" });
  const north = await seed.employee({ firstName: "Ben" });
  const south = await seed.employee();
  await seed.employee();
  const before = await employeesWithFields(orm, activeOptions);
  await setValue(before, west.id, "example.territory", "west");
  await setValue(before, north.id, "example.territory", "north");
  await setValue(before, south.id, "example.territory", "south");
  const employees = await employeesWithFields(orm);

  const page = await employees.listEmployees(ADMIN, {
    filter: { fields: [{ field: "example.territory", inJson: ["west", "north"] }] },
  });

  expect(ids(page)).toEqual([west.id, north.id]);
});

test("lists people whose badge name contains the text, ignoring case", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const match = await seed.employee();
  const other = await seed.employee();
  await seed.employee();
  await setValue(employees, match.id, "example.badgeName", "Coach Kit");
  await setValue(employees, other.id, "example.badgeName", "Coach Sam");

  const page = await employees.listEmployees(ADMIN, {
    filter: { fields: [{ field: "example.badgeName", contains: "kIT" }] },
  });

  expect(ids(page)).toEqual([match.id]);
});

test("counts a deleted account owner as an empty value", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const deleted = await seed.employee();
  const orphan = await seed.employee();
  const held = await seed.employee();
  await setValue(employees, orphan.id, "example.accountOwner", deleted.id);
  await setValue(employees, held.id, "example.accountOwner", orphan.id);
  await employees.deleteEmployee(ADMIN, { id: deleted.id });

  const page = await employees.listEmployees(ADMIN, {
    filter: { fields: [{ field: "example.accountOwner", isEmpty: true }] },
  });

  expect(ids(page)).toEqual([orphan.id]);
});

test("finds nobody by the ID of a deleted account owner", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const holder = await seed.employee();
  const owner = await seed.employee();
  const fieldId = "example.accountOwner";
  await setValue(employees, holder.id, fieldId, owner.id);
  await employees.deleteEmployee(ADMIN, { id: owner.id });

  const page = await employees.listEmployees(ADMIN, {
    filter: { fields: [{ field: fieldId, equalsJson: owner.id }] },
  });

  expect(ids(page)).toEqual([]);
});

test("applies all 20 custom filters at the limit", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const both = await seed.employee();
  const territoryOnly = await seed.employee();
  const quotaOnly = await seed.employee();
  for (const id of [both.id, territoryOnly.id])
    await setValue(employees, id, "example.territory", "north");
  for (const id of [both.id, quotaOnly.id]) await setValue(employees, id, "example.quota", 0);

  const fields = [
    ...Array.from({ length: 19 }, () => ({ field: "example.territory", equalsJson: "north" })),
    { field: "example.quota", equalsJson: 0 },
  ];
  const page = await employees.listEmployees(ADMIN, { filter: { fields } });

  expect(ids(page)).toEqual([both.id]);
});

test("refuses 21 filters before checking the first field", async ({ orm }) => {
  const { listEmployees } = await employeesWithFields(orm);
  const fields = Array.from({ length: 21 }, () => ({ field: "example.unknown", isEmpty: true }));

  await expect(listEmployees(ADMIN, { filter: { fields } })).rejects.toMatchObject(
    invalidInput("filter", "too_many"),
  );
});

test.for(["example.unknown", "example.inactive", "example.sensitive"])(
  "refuses a filter naming %s",
  async (fieldId, { orm }) => {
    const employees = await employeesWithFields(orm, restrictedFields);

    const fields = [
      { field: "example.quota", equalsJson: 0 },
      { field: fieldId, isEmpty: true },
    ];

    await expect(employees.listEmployees(ADMIN, { filter: { fields } })).rejects.toMatchObject(
      invalidInput(`filter.${fieldId}`, "not_filterable"),
    );
  },
);

test.for([
  { name: "both operators", equalsJson: 0, isEmpty: false },
  { name: "no operator", equalsJson: null, isEmpty: null },
])("refuses a custom filter with $name", async ({ equalsJson, isEmpty }, { orm }) => {
  const employees = await employeesWithFields(orm);

  await expect(
    employees.listEmployees(ADMIN, {
      filter: { fields: [{ field: "example.quota", equalsJson, isEmpty }] },
    }),
  ).rejects.toMatchObject(invalidInput("filter.example.quota", "invalid"));
});

test.for(invalidValues)(
  "refuses $reason for $fieldId",
  async ({ fieldId, equalsJson }, { orm }) => {
    const employees = await employeesWithFields(orm);

    await expect(
      employees.listEmployees(ADMIN, { filter: { fields: [{ field: fieldId, equalsJson }] } }),
    ).rejects.toMatchObject(invalidInput(`filter.${fieldId}`, "invalid"));
  },
);
