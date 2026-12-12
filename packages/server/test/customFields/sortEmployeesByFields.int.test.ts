import {
  activeOptions,
  ADMIN,
  employeesWithFields,
  EXAMPLE_FIELDS,
  expect,
  ids,
  invalidInput,
  reportsReader,
  restrictedFields,
  setValue,
  sortValues,
  southFirst,
  test,
} from "#test/support";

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

function order(customFieldId: string, direction: "ASC" | "DESC") {
  return { field: "CUSTOM_FIELD", customFieldId, direction } as const;
}
