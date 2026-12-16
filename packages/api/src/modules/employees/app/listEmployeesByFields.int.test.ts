import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";

import {
  ADMIN,
  calendarDate,
  customFieldsService,
  employeeServices,
  expect,
  OWNER,
  signedIn,
  test,
} from "#test/support";

import { employments } from "../db";

const CUSTOM_PERSON_FIELD: CustomFieldDeclaration = {
  id: "example.accountOwner",
  on: "Employee",
  type: "person",
  label: "Account owner",
  position: 10,
};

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

test("lists the people in a department selected by uppercase UUID", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const sales = await seed.department("Sales");
  const match = await seed.employee({ departmentId: sales.id });
  await seed.employee();

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "department", inJson: [sales.id.toUpperCase()] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match.id]);
});

test("lists people outside the excluded departments, including people in none", async ({
  orm,
  seed,
}) => {
  const { listEmployees, countByDepartment } = employeeServices(orm);
  const sales = await seed.department("Sales");
  const ops = await seed.department("Ops");
  await seed.employee({ firstName: "Ada", departmentId: sales.id });
  const ben = await seed.employee({ firstName: "Ben", departmentId: ops.id });
  const cara = await seed.employee({ firstName: "Cara" });
  const filter = {
    fields: [{ field: "department", notInJson: [sales.id.toUpperCase()] }],
  };

  const page = await listEmployees(OWNER, { filter });
  const counts = await countByDepartment(OWNER, filter);

  expect(page.edges.map(({ node }) => node.id)).toEqual([ben.id, cara.id]);
  expect(counts.reduce((total, { count }) => total + count, 0)).toBe(page.edges.length);
});

test("lists people outside the excluded locations, including people in none", async ({
  orm,
  seed,
}) => {
  const { listEmployees } = employeeServices(orm);
  const leeds = await seed.location("Leeds");
  const york = await seed.location("York");
  await seed.employee({ firstName: "Ada", locationId: leeds.id });
  const ben = await seed.employee({ firstName: "Ben", locationId: york.id });
  const cara = await seed.employee({ firstName: "Cara" });

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "location", notInJson: [leeds.id] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([ben.id, cara.id]);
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

test("lists people not managed by the excluded manager", async ({ orm, seed }) => {
  const { listEmployees } = employeeServices(orm);
  const mia = await seed.employee({ firstName: "Mia" });
  const robin = await seed.employee({ firstName: "Robin" });
  const ada = await seed.employee({ firstName: "Ada" });
  const ben = await seed.employee({ firstName: "Ben" });
  const cara = await seed.employee({ firstName: "Cara" });
  await seed.manager(ada.id, mia.id);
  await seed.manager(ben.id, robin.id);

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "manager", notInJson: [mia.id] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([ben.id, cara.id, mia.id, robin.id]);
});

test("lists people whose person custom field avoids the excluded person", async ({ orm, seed }) => {
  const customFields = customFieldsService(orm, [{ id: "example", fields: [CUSTOM_PERSON_FIELD] }]);
  await customFields.load();
  const { listEmployees, updateEmployee, deleteEmployee } = employeeServices(orm, {
    customFields,
  });
  const listed = await seed.employee({ firstName: "Ada" });
  const holder = await seed.employee({ firstName: "Ben" });
  const deleted = await seed.employee({ firstName: "Cara" });
  const orphan = await seed.employee({ firstName: "Dan" });
  const empty = await seed.employee({ firstName: "Eve" });
  await updateEmployee(ADMIN, {
    id: listed.id,
    fields: [{ fieldId: CUSTOM_PERSON_FIELD.id, valueJson: listed.id }],
  });
  await updateEmployee(ADMIN, {
    id: holder.id,
    fields: [{ fieldId: CUSTOM_PERSON_FIELD.id, valueJson: listed.id }],
  });
  await updateEmployee(ADMIN, {
    id: orphan.id,
    fields: [{ fieldId: CUSTOM_PERSON_FIELD.id, valueJson: deleted.id }],
  });
  await deleteEmployee(ADMIN, { id: deleted.id });

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: CUSTOM_PERSON_FIELD.id, notInJson: [listed.id] }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([orphan.id, empty.id]);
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
  {
    name: "too many department IDs",
    condition: {
      field: "department",
      inJson: Array<string>(101).fill("00000000-0000-4000-8000-000000000001"),
    },
    code: "invalid",
  },
  {
    name: "an unknown department ID in notIn",
    condition: {
      field: "department",
      notInJson: ["00000000-0000-4000-8000-000000000001"],
    },
    code: "invalid",
  },
  {
    name: "too many department IDs in notIn",
    condition: {
      field: "department",
      notInJson: Array<string>(101).fill("00000000-0000-4000-8000-000000000001"),
    },
    code: "invalid",
  },
])("refuses a filter with $name", async ({ condition, code }, { orm }) => {
  const { listEmployees } = employeeServices(orm);

  await expect(listEmployees(OWNER, { filter: { fields: [condition] } })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: `filter.${condition.field}`, code }],
  });
});
