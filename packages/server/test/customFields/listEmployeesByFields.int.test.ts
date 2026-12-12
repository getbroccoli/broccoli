import {
  activeOptions,
  ADMIN,
  employeesWithFields,
  EXAMPLE_FIELDS,
  expect,
  fieldValues,
  invalidValues,
  reportsReader,
  restrictedFields,
  setValue,
  sortValues,
  southFirst,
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

test.for(sortValues)(
  "sorts by $fieldId with empty people last in both directions",
  async ({ fieldId, low, high }, { orm, seed }) => {
    const employees = await employeesWithFields(orm, southFirst);
    const first = await seed.employee({ firstName: "Zoe" });
    const last = await seed.employee({ firstName: "Ben" });
    const empty = await seed.employee({ firstName: "Ada" });
    await setValue(employees, first.id, fieldId, low);
    await setValue(employees, last.id, fieldId, high);

    const asc = await employees.listEmployees(ADMIN, { orderBy: order(fieldId, "ASC") });
    const desc = await employees.listEmployees(ADMIN, { orderBy: order(fieldId, "DESC") });

    expect(ids(asc)).toEqual([first.id, last.id, empty.id]);
    expect(ids(desc)).toEqual([last.id, first.id, empty.id]);
  },
);

test("sorts an inactive territory by position and empty values last", async ({ orm, seed }) => {
  const fieldId = "example.territory";
  const before = await employeesWithFields(orm, activeOptions);
  const north = await seed.employee({ firstName: "Zoe" });
  const south = await seed.employee({ firstName: "Sam" });
  const west = await seed.employee({ firstName: "Ben" });
  const empty = await seed.employee({ firstName: "Ada" });
  await setValue(before, north.id, fieldId, "north");
  await setValue(before, south.id, fieldId, "south");
  await setValue(before, west.id, fieldId, "west");
  const employees = await employeesWithFields(orm);

  const asc = await employees.listEmployees(ADMIN, { orderBy: order(fieldId, "ASC") });
  const desc = await employees.listEmployees(ADMIN, { orderBy: order(fieldId, "DESC") });

  expect(ids(asc)).toEqual([north.id, south.id, west.id, empty.id]);
  expect(ids(desc)).toEqual([west.id, south.id, north.id, empty.id]);
});

test("sorts reports by account owner name and groups unreadable owners with empty values", async ({
  orm,
  seed,
}) => {
  const employees = await employeesWithFields(orm);
  const manager = await seed.employee();
  const stone = await seed.employee({ firstName: "Ada", lastName: "Stone" });
  const ash = await seed.employee({ firstName: "ada", lastName: "Ash" });
  const outsider = await seed.employee({ firstName: "Aaron" });
  const byStone = await seed.employee({ firstName: "Ben" });
  const byAsh = await seed.employee({ firstName: "Cam" });
  const byOutsider = await seed.employee({ firstName: "Zoe" });
  const empty = await seed.employee({ firstName: "Dee" });
  for (const report of [stone, ash, byStone, byAsh, byOutsider, empty])
    await seed.manager(report.id, manager.id);
  const ctx = reportsReader(orm, manager.id);
  const fieldId = "example.accountOwner";
  await setValue(employees, byStone.id, fieldId, stone.id);
  await setValue(employees, byAsh.id, fieldId, ash.id);
  await setValue(employees, byOutsider.id, fieldId, outsider.id);

  const asc = await employees.listEmployees(ctx, { orderBy: order(fieldId, "ASC") });
  const desc = await employees.listEmployees(ctx, { orderBy: order(fieldId, "DESC") });

  expect(ids(asc)).toEqual([byAsh.id, byStone.id, ash.id, stone.id, empty.id, byOutsider.id]);
  expect(ids(desc)).toEqual([byStone.id, byAsh.id, byOutsider.id, empty.id, stone.id, ash.id]);
});

test("breaks custom sort ties by first name, last name and ID in the sort direction", async ({
  orm,
  seed,
}) => {
  const employees = await employeesWithFields(orm);
  const first = await seed.employee({ firstName: "ada", lastName: "Zulu" });
  const last = await seed.employee({ firstName: "Sam", lastName: "Zulu" });
  const twin = await seed.employee({ firstName: "sam", lastName: "adams" });
  const otherTwin = await seed.employee({ firstName: "Sam", lastName: "Adams" });
  for (const { id } of [first, last, twin, otherTwin])
    await setValue(employees, id, "example.quota", 0);
  const expected = [first.id, ...[twin.id, otherTwin.id].sort(), last.id];

  const asc = await employees.listEmployees(ADMIN, { orderBy: order("example.quota", "ASC") });
  const desc = await employees.listEmployees(ADMIN, { orderBy: order("example.quota", "DESC") });

  expect(ids(asc)).toEqual(expected);
  expect(ids(desc)).toEqual(expected.toReversed());
});

test("pages through a choice field with 3000 options in position order", async ({ orm, seed }) => {
  const fieldId = "example.region";
  const options = Array.from({ length: 3000 }, (_, index) => {
    const position = index + 1;
    return { id: `o${position}`, label: `Region ${position}`, position };
  });
  const employees = await employeesWithFields(orm, [
    ...EXAMPLE_FIELDS,
    { id: fieldId, on: "Employee", type: "choice", label: "Region", position: 70, options },
  ]);
  const last = await seed.employee();
  const first = await seed.employee();
  const middle = await seed.employee();
  await setValue(employees, last.id, fieldId, "o3000");
  await setValue(employees, first.id, fieldId, "o2");
  await setValue(employees, middle.id, fieldId, "o1500");
  const args = { first: 1, orderBy: order(fieldId, "ASC") };

  const one = await employees.listEmployees(ADMIN, args);
  const two = await employees.listEmployees(ADMIN, { ...args, after: one.pageInfo.endCursor });
  const three = await employees.listEmployees(ADMIN, { ...args, after: two.pageInfo.endCursor });

  const pages = [one, two, three];
  expect(pages.map(ids)).toEqual([[first.id], [middle.id], [last.id]]);
  expect(pages.map((page) => page.pageInfo.hasNextPage)).toEqual([true, true, false]);
});

test.for(["ASC", "DESC"] as const)(
  "pages through quotas and then empty values in %s order",
  async (direction, { orm, seed }) => {
    const employees = await employeesWithFields(orm);
    const emptyA = await seed.employee({ firstName: "Ada" });
    const emptyB = await seed.employee({ firstName: "Bea" });
    const emptyC = await seed.employee({ firstName: "Cam" });
    const low = await seed.employee({ firstName: "Zoe" });
    const middle = await seed.employee({ firstName: "Eve" });
    const high = await seed.employee({ firstName: "Dan" });
    await setValue(employees, low.id, "example.quota", 2);
    await setValue(employees, middle.id, "example.quota", 7);
    await setValue(employees, high.id, "example.quota", 12);
    const orderBy = order("example.quota", direction);

    const { listEmployees } = employees;
    const all = await listEmployees(ADMIN, { first: 100, orderBy });
    const args = { first: 2, orderBy };
    const first = await listEmployees(ADMIN, args);
    const second = await listEmployees(ADMIN, { ...args, after: first.pageInfo.endCursor });
    const third = await listEmployees(ADMIN, { ...args, after: second.pageInfo.endCursor });

    const expected =
      direction === "ASC"
        ? [low.id, middle.id, high.id, emptyA.id, emptyB.id, emptyC.id]
        : [high.id, middle.id, low.id, emptyC.id, emptyB.id, emptyA.id];
    const pages = [first, second, third];
    expect(ids(all)).toEqual(expected);
    expect(pages.flatMap(ids)).toEqual(expected);
    expect(pages.map((page) => page.edges.length)).toEqual([2, 2, 2]);
    expect(pages.map((page) => page.pageInfo.hasNextPage)).toEqual([true, true, false]);
  },
);

test("refuses a quota cursor on a territory sort", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const holder = await seed.employee();
  await seed.employee();
  await setValue(employees, holder.id, "example.quota", 10);
  const quota = { first: 1, orderBy: order("example.quota", "ASC") };
  const after = (await employees.listEmployees(ADMIN, quota)).edges[0]!.cursor;
  const orderBy = order("example.territory", "ASC");

  await expect(employees.listEmployees(ADMIN, { after, orderBy })).rejects.toMatchObject(
    invalidInput("after", "invalid"),
  );
});

test.for([undefined, "example.unknown", "example.inactive", "example.sensitive"])(
  "refuses a custom sort with field ID %s",
  async (customFieldId, { orm }) => {
    const employees = await employeesWithFields(orm, restrictedFields);

    await expect(
      employees.listEmployees(ADMIN, {
        orderBy: { field: "CUSTOM_FIELD", customFieldId },
      }),
    ).rejects.toMatchObject(invalidInput("orderBy.customFieldId", "not_found"));
  },
);

function ids(page: { edges: { node: { id: string } }[] }) {
  return page.edges.map(({ node }) => node.id);
}

function order(customFieldId: string, direction: "ASC" | "DESC") {
  return { field: "CUSTOM_FIELD", customFieldId, direction } as const;
}

function invalidInput(field: string, code: string) {
  const fieldErrors = [{ field, code }];
  return { code: "INVALID_INPUT", message: "The input is invalid.", fieldErrors };
}
