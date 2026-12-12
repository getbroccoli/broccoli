import { calendarDate, employeeServices, expect, OWNER, signedIn, test } from "#test/support";

import { employments } from "../db";

test("lists employees in name order across pages", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const zoe = await seed.employee({ firstName: "Zoe", lastName: "Adams" });
  const samZ = await seed.employee({ firstName: "Sam", lastName: "Zimmer" });
  const ada = await seed.employee({ firstName: "ada", lastName: "Stone" });
  const samA = await seed.employee({ firstName: "sam", lastName: "adams" });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Young" });

  const firstPage = await listEmployees(OWNER, { first: 2 });

  expect(firstPage.edges.map((edge) => edge.node.id)).toEqual([ada.id, ben.id]);
  expect(firstPage.pageInfo).toEqual({
    hasNextPage: true,
    endCursor: firstPage.edges.at(-1)?.cursor,
  });

  const secondPage = await listEmployees(OWNER, {
    first: 2,
    after: firstPage.pageInfo.endCursor,
  });

  expect(secondPage.edges.map((edge) => edge.node.id)).toEqual([samA.id, samZ.id]);
  expect(secondPage.pageInfo).toEqual({
    hasNextPage: true,
    endCursor: secondPage.edges.at(-1)?.cursor,
  });

  const thirdPage = await listEmployees(OWNER, {
    first: 2,
    after: secondPage.pageInfo.endCursor,
  });

  expect(thirdPage.edges.map((edge) => edge.node.id)).toEqual([zoe.id]);
  expect(thirdPage.pageInfo).toEqual({
    hasNextPage: false,
    endCursor: thirdPage.edges.at(-1)?.cursor,
  });
});

test("pages stably through employees with the same name", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const firstSam = await seed.employee({ firstName: "Sam", lastName: "Lee" });
  const secondSam = await seed.employee({ firstName: "Sam", lastName: "Lee" });
  const [firstId, secondId] = [firstSam.id, secondSam.id].sort();

  const firstPage = await listEmployees(OWNER, { first: 1 });

  expect(firstPage.edges.map((edge) => edge.node.id)).toEqual([firstId]);
  expect(firstPage.pageInfo).toEqual({
    hasNextPage: true,
    endCursor: firstPage.edges.at(-1)?.cursor,
  });

  const secondPage = await listEmployees(OWNER, {
    first: 1,
    after: firstPage.pageInfo.endCursor,
  });

  expect(secondPage.edges.map((edge) => edge.node.id)).toEqual([secondId]);
  expect(secondPage.pageInfo).toEqual({
    hasNextPage: false,
    endCursor: secondPage.edges.at(-1)?.cursor,
  });
});

test("sorts by name in descending order", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const samA = await seed.employee({ firstName: "sam", lastName: "adams" });
  const ada = await seed.employee({ firstName: "Ada" });
  const samZ = await seed.employee({ firstName: "Sam", lastName: "Zimmer" });

  const page = await listEmployees(OWNER, { orderBy: { field: "NAME", direction: "DESC" } });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([samZ.id, samA.id, ada.id]);
});

test("sorts by email", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const zoe = await seed.employee({ firstName: "Ada", email: "zoe@example.com" });
  const ada = await seed.employee({ firstName: "Zoe", email: "ada@example.com" });
  const ben = await seed.employee({ firstName: "Ben", email: "ben@example.com" });

  const page = await listEmployees(OWNER, { orderBy: { field: "EMAIL", direction: "ASC" } });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([ada.id, ben.id, zoe.id]);
});

test("sorts by start date with employees without one last", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const undated = await seed.employee({ startDate: null });
  const later = await seed.employee({ startDate: "2026-03-01" });
  const earlier = await seed.employee({ startDate: "2026-02-28" });

  const page = await listEmployees(OWNER, { orderBy: { field: "START_DATE", direction: "ASC" } });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([earlier.id, later.id, undated.id]);
});

test("sorts by start date descending with employees without one still last", async ({
  orm,
  seed,
}) => {
  const { listEmployees } = employeeServices(orm);
  const earlier = await seed.employee({ startDate: "2026-02-28" });
  const undated = await seed.employee({ startDate: null });
  const later = await seed.employee({ startDate: "2026-03-01" });

  const page = await listEmployees(OWNER, { orderBy: { field: "START_DATE", direction: "DESC" } });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([later.id, earlier.id, undated.id]);
});

test("pages through a start date order that includes employees without one", async ({
  orm,
  seed,
}) => {
  const { listEmployees } = employeeServices(orm);
  const firstUndated = await seed.employee({ startDate: null });
  const later = await seed.employee({ startDate: "2026-03-01" });
  const secondUndated = await seed.employee({ startDate: null });
  const earlier = await seed.employee({ startDate: "2026-02-28" });
  const undatedIds = [firstUndated.id, secondUndated.id].sort();

  const firstPage = await listEmployees(OWNER, {
    first: 2,
    orderBy: { field: "START_DATE", direction: "ASC" },
  });

  expect(firstPage.edges.map((edge) => edge.node.id)).toEqual([earlier.id, later.id]);
  expect(firstPage.pageInfo).toEqual({
    hasNextPage: true,
    endCursor: firstPage.edges.at(-1)?.cursor,
  });

  const secondPage = await listEmployees(OWNER, {
    first: 2,
    after: firstPage.pageInfo.endCursor,
    orderBy: { field: "START_DATE", direction: "ASC" },
  });

  expect(secondPage.edges.map((edge) => edge.node.id)).toEqual(undatedIds);
  expect(secondPage.pageInfo).toEqual({
    hasNextPage: false,
    endCursor: secondPage.edges.at(-1)?.cursor,
  });
});

test("finds employees whose first name, last name or email contains the search, ignoring case", async ({
  orm,
  seed,
}) => {
  const { listEmployees } = employeeServices(orm);
  const firstNameMatch = await seed.employee({ firstName: "AlphaBeta" });
  const lastNameMatch = await seed.employee({ firstName: "Ben", lastName: "MyALPHAName" });
  const emailMatch = await seed.employee({ firstName: "Cara", email: "team.alpha@example.com" });
  await seed.employee({ firstName: "Dora", lastName: "Stone", email: "dora@example.com" });

  const page = await listEmployees(OWNER, { filter: { search: " aLpHa " } });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([
    firstNameMatch.id,
    lastNameMatch.id,
    emailMatch.id,
  ]);
});

test.for(["Avery Stone", " aVeRy sToNe ", "ery Sto"])(
  "finds employees by full name with search %j",
  async (search, { orm, seed }) => {
    const { listEmployees } = employeeServices(orm);
    const match = await seed.employee({ firstName: "Avery", lastName: "Stone" });
    await seed.employee({ firstName: "Avery", lastName: "Reed" });
    await seed.employee({ firstName: "Robin", lastName: "Stone" });

    const page = await listEmployees(OWNER, { filter: { search } });

    expect(page.edges.map((edge) => edge.node.id)).toEqual([match.id]);
  },
);

test("treats percent and underscore in a search literally", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const percent = await seed.employee({ firstName: "Percent%Name" });
  const underscore = await seed.employee({ firstName: "Underscore_Name" });
  await seed.employee({ firstName: "Ordinary" });

  const percentPage = await listEmployees(OWNER, { filter: { search: "%" } });
  const underscorePage = await listEmployees(OWNER, { filter: { search: "_" } });

  expect(percentPage.edges.map((edge) => edge.node.id)).toEqual([percent.id]);
  expect(underscorePage.edges.map((edge) => edge.node.id)).toEqual([underscore.id]);
});

test("refuses a search longer than 100 characters", async ({ orm }) => {
  const { listEmployees } = employeeServices(orm);

  await expect(listEmployees(OWNER, { filter: { search: "a".repeat(101) } })).rejects.toMatchObject(
    {
      code: "INVALID_INPUT",
      message: "The input is invalid.",
      fieldErrors: [{ field: "search", code: "too_long" }],
    },
  );
});

test("lists the people in either selected department", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const engineering = await seed.department("Engineering");
  const operations = await seed.department("Operations");
  const sales = await seed.department("Sales");
  const ada = await seed.employee({ firstName: "Ada", departmentId: engineering.id });
  const ben = await seed.employee({ firstName: "Ben", departmentId: operations.id });
  await seed.employee({ departmentId: sales.id });
  await seed.employee();

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "department", inJson: [engineering.id, operations.id] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([ada.id, ben.id]);
});

test("lists the people at the selected location", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const leeds = await seed.location("Leeds");
  const york = await seed.location("York");
  const match = await seed.employee({ locationId: leeds.id });
  await seed.employee({ locationId: york.id });
  await seed.employee();

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "location", equalsJson: leeds.id }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match.id]);
});

test("lists people whose job title contains the text, ignoring case", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const match = await seed.employee({ jobTitle: "Senior Engineer" });
  await seed.employee({ jobTitle: "Designer" });
  await seed.employee();

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "jobTitle", contains: "eNGin" }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match.id]);
});

test("lists people without a job title", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const untitled = await seed.employee();
  await seed.employee({ jobTitle: "Engineer" });

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "jobTitle", isEmpty: true }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([untitled.id]);
});

test.for([
  {
    name: "is on or after the lower bound",
    condition: { fromJson: "2026-02-01" },
    names: ["Ben", "Cara", "Dan"],
  },
  {
    name: "is on or before the upper bound",
    condition: { toJson: "2026-03-01" },
    names: ["Ada", "Ben", "Cara"],
  },
  {
    name: "is between both bounds, inclusive",
    condition: { fromJson: "2026-02-01", toJson: "2026-03-01" },
    names: ["Ben", "Cara"],
  },
])(
  "lists people whose first employment's start date $name",
  async ({ condition, names }, { orm, seed }) => {
    const { listEmployees } = employeeServices(orm);
    const ada = await seed.employee({ firstName: "Ada", startDate: "2026-02-15" });
    await seed.employee({ firstName: "Ben", startDate: "2026-02-01" });
    await seed.employee({ firstName: "Cara", startDate: "2026-03-01" });
    await seed.employee({ firstName: "Dan", startDate: "2026-03-02" });
    await seed.employee({ firstName: "Eve" });
    await orm.insert(employments).values({
      employeeId: ada.id,
      startDate: calendarDate("2026-01-31"),
      endDate: calendarDate("2026-02-05"),
    });

    const page = await listEmployees(OWNER, {
      filter: { fields: [{ field: "startDate", ...condition }] },
    });

    expect(page.edges.map(({ node }) => node.firstName)).toEqual(names);
  },
);

test("lists people without a start date", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const undated = await seed.employee();
  await seed.employee({ startDate: "2026-02-01" });

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "startDate", isEmpty: true }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([undated.id]);
});

test("lists the current reports of either selected manager", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const mia = await seed.employee();
  const robin = await seed.employee();
  const sam = await seed.employee();
  const ada = await seed.employee({ firstName: "Ada" });
  const ben = await seed.employee({ firstName: "Ben" });
  const cara = await seed.employee({ firstName: "Cara", startDate: "2021-01-01" });
  await seed.manager(ada.id, mia.id);
  await seed.manager(ben.id, robin.id);
  await seed.manager(cara.id, sam.id);
  await orm.insert(employments).values({
    employeeId: cara.id,
    directManagerId: mia.id,
    startDate: calendarDate("2020-01-01"),
    endDate: calendarDate("2020-12-31"),
  });

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "manager", inJson: [mia.id, robin.id] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([ada.id, ben.id]);
});

test("lists the signed-in caller's direct reports when the manager is me", async ({
  orm,
  seed,
}) => {
  const { listEmployees } = employeeServices(orm);
  const mia = await seed.employee();
  const ann = await seed.employee();
  const leo = await seed.employee();
  await seed.manager(ann.id, mia.id);
  await seed.manager(leo.id, ann.id);
  const ctx = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: mia.id });

  const page = await listEmployees(ctx, { filter: { fields: [{ field: "manager", isMe: true }] } });

  expect(page.edges.map(({ node }) => node.id)).toEqual([ann.id]);
});

test("lists people without a manager", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "manager", isEmpty: true }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([manager.id]);
});

test("lists only people matching the search and every field condition", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const sales = await seed.department("Sales");
  const match = await seed.employee({
    firstName: "Avery",
    departmentId: sales.id,
    jobTitle: "Lead",
  });
  await seed.employee({ firstName: "Ben", departmentId: sales.id, jobTitle: "Lead" });
  await seed.employee({ firstName: "Avery", jobTitle: "Lead" });
  await seed.employee({ firstName: "Avery", departmentId: sales.id, jobTitle: "Analyst" });

  const page = await listEmployees(OWNER, {
    filter: {
      search: "Avery",
      fields: [
        { field: "department", inJson: [sales.id] },
        { field: "jobTitle", contains: "lead" },
      ],
    },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match.id]);
});

test.for([
  {
    name: "an unknown field",
    condition: { field: "unknown", isEmpty: true },
    code: "not_filterable",
  },
  {
    name: "a text operator on a start date",
    condition: { field: "startDate", contains: "2026" },
    code: "invalid",
  },
  {
    name: "an unknown department ID",
    condition: { field: "department", inJson: ["00000000-0000-4000-8000-000000000001"] },
    code: "invalid",
  },
])("refuses a filter with $name", async ({ condition, code }, { orm }) => {
  const { listEmployees } = employeeServices(orm);

  await expect(listEmployees(OWNER, { filter: { fields: [condition] } })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: `filter.${condition.field}`, code }],
  });
});

test("refuses a cursor issued under another order", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  await seed.employee();
  await seed.employee();
  const firstPage = await listEmployees(OWNER, {
    first: 1,
    orderBy: { field: "NAME", direction: "ASC" },
  });
  const cursor = firstPage.edges[0]!.cursor;

  await expect(
    listEmployees(OWNER, {
      first: 1,
      after: cursor,
      orderBy: { field: "EMAIL", direction: "ASC" },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The input is invalid.",
    fieldErrors: [{ field: "after", code: "invalid" }],
  });
});
