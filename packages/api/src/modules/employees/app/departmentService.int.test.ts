import {
  ADMIN,
  createRecordHistoryService,
  EMPLOYEE,
  employeeServices,
  expect,
  OWNER,
  test,
} from "#test/support";

test("stores a trimmed department name with its original case", async ({ orm }) => {
  const departments = employeeServices(orm);

  const department = await departments.createDepartment(ADMIN, { name: "  Engineering  " });

  expect(department).toEqual({ id: expect.any(String) as unknown, name: "Engineering" });
  expect(await departments.listDepartments(OWNER)).toEqual([{ ...department, peopleCount: 0 }]);
});

test.for([
  { name: "   ", code: "required" },
  { name: "a".repeat(101), code: "too_long" },
])("refuses a new department name with error $code", async ({ name, code }, { orm }) => {
  const departments = employeeServices(orm);

  await expect(departments.createDepartment(OWNER, { name })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code }],
  });

  expect(await departments.listDepartments(OWNER)).toEqual([]);
});

test("refuses a name another department has, ignoring case and surrounding spaces", async ({
  orm,
  seed,
}) => {
  const engineering = await seed.department("Engineering");
  const departments = employeeServices(orm);

  await expect(
    departments.createDepartment(OWNER, { name: "  ENGINEERING  " }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken" }],
  });

  expect(await departments.listDepartments(OWNER)).toEqual([{ ...engineering, peopleCount: 0 }]);
});

test("renames a department without changing its id", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const departments = employeeServices(orm);

  const renamed = await departments.updateDepartment(ADMIN, {
    id: department.id,
    name: "  Platform  ",
  });

  expect(renamed).toEqual({ id: department.id, name: "Platform", peopleCount: 0 });
  expect(await departments.listDepartments(OWNER)).toEqual([renamed]);
});

test("allows a department's own name in another case", async ({ orm, seed }) => {
  const department = await seed.department("engineering");

  expect(
    await employeeServices(orm).updateDepartment(OWNER, {
      id: department.id,
      name: "Engineering",
    }),
  ).toEqual({
    id: department.id,
    name: "Engineering",
    peopleCount: 0,
  });
});

test("returns the people count of a renamed department", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  await seed.employee({ departmentId: department.id });
  await seed.employee({ departmentId: department.id });
  const departments = employeeServices(orm);

  expect(
    await departments.updateDepartment(ADMIN, { id: department.id, name: "Platform" }),
  ).toEqual({ id: department.id, name: "Platform", peopleCount: 2 });
});

test("refuses renaming a department to another department's name", async ({ orm, seed }) => {
  const engineering = await seed.department("Engineering");
  const platform = await seed.department("Platform");
  const departments = employeeServices(orm);

  await expect(
    departments.updateDepartment(OWNER, { id: platform.id, name: " engineering " }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken" }],
  });

  expect(await departments.listDepartments(OWNER)).toEqual([
    { ...engineering, peopleCount: 0 },
    { ...platform, peopleCount: 0 },
  ]);
});

test.for(["not-a-uuid", "00000000-0000-4000-8000-000000000001"])(
  "refuses renaming a department with unknown id %s",
  async (id, { orm }) => {
    await expect(
      employeeServices(orm).updateDepartment(OWNER, { id, name: "Engineering" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "No department has this id.",
    });
  },
);

test.for(["not-a-uuid", "00000000-0000-4000-8000-000000000001"])(
  "refuses deleting a department with unknown id %s",
  async (id, { orm }) => {
    await expect(employeeServices(orm).deleteDepartment(OWNER, { id })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "No department has this id.",
    });
  },
);

test("deletes a department nobody is in", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const departments = employeeServices(orm);

  expect(await departments.deleteDepartment(ADMIN, { id: department.id })).toEqual({
    deletedDepartmentId: department.id,
  });

  expect(await departments.listDepartments(OWNER)).toEqual([]);
});

test("refuses deleting a department someone is in", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const employee = await seed.employee({ departmentId: department.id });
  const departments = employeeServices(orm);

  await expect(departments.deleteDepartment(OWNER, { id: department.id })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Move everyone out of Engineering first.",
  });

  expect(await departments.listDepartments(OWNER)).toEqual([{ ...department, peopleCount: 1 }]);
  expect(await departments.readEmployee(OWNER, employee.id)).toEqual(employee);
});

test("lists departments by name ignoring case and counts only their people", async ({
  orm,
  seed,
}) => {
  const platform = await seed.department("Platform");
  const engineering = await seed.department("engineering");
  await seed.employee({ departmentId: engineering.id });
  await seed.employee({ departmentId: platform.id });
  await seed.employee();
  const departments = employeeServices(orm);

  expect(await departments.listDepartments(OWNER)).toEqual([
    { ...engineering, peopleCount: 1 },
    { ...platform, peopleCount: 1 },
  ]);
});

test.for([
  { profile: "OWNER", ctx: OWNER },
  { profile: "ADMIN", ctx: ADMIN },
  { profile: "EMPLOYEE", ctx: EMPLOYEE },
])("allows an $profile to list department names", async ({ ctx }, { orm, seed }) => {
  const department = await seed.department("Engineering");

  expect(await employeeServices(orm).listDepartments(ctx)).toMatchObject([department]);
});

test("refuses an employee creating a department", async ({ orm }) => {
  const departments = employeeServices(orm);

  await expect(
    departments.createDepartment(EMPLOYEE, { name: "Engineering" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  expect(await departments.listDepartments(OWNER)).toEqual([]);
});

test("refuses an employee renaming a department", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const departments = employeeServices(orm);

  await expect(
    departments.updateDepartment(EMPLOYEE, { id: department.id, name: "Platform" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await departments.listDepartments(OWNER)).toEqual([{ ...department, peopleCount: 0 }]);
});

test("refuses an employee deleting a department", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const departments = employeeServices(orm);

  await expect(departments.deleteDepartment(EMPLOYEE, { id: department.id })).rejects.toMatchObject(
    {
      code: "FORBIDDEN",
    },
  );

  expect(await departments.listDepartments(OWNER)).toEqual([{ ...department, peopleCount: 0 }]);
});

test("refuses a null department name", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const departments = employeeServices(orm);

  await expect(
    departments.updateDepartment(ADMIN, { id: department.id, name: null }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "required" }],
  });

  expect(await departments.listDepartments(ADMIN)).toEqual([{ ...department, peopleCount: 0 }]);
});

test("keeps a department's history through creation, updates and deletion", async ({ orm }) => {
  const departments = employeeServices(orm);

  const { id } = await departments.createDepartment(ADMIN, { name: "Sales" });
  await departments.updateDepartment(ADMIN, { id, name: "Growth" });
  await departments.deleteDepartment(ADMIN, { id });

  const { edges } = await createRecordHistoryService().read(orm, "department", id, {});
  expect(edges.map(({ node }) => [node.operation, node.changes])).toEqual([
    ["DELETED", [{ field: "name", oldValue: "Growth", newValue: null }]],
    ["UPDATED", [{ field: "name", oldValue: "Sales", newValue: "Growth" }]],
    ["CREATED", [{ field: "name", oldValue: null, newValue: "Sales" }]],
  ]);
});
