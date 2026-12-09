import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  EMPLOYEE_GRID,
  EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  employeeServices,
  expect,
  OWNER,
  permissionProfileService,
  readProfileDefinitions,
  signedIn,
  test,
} from "#test/support";

test.for(["jobTitle", "firstName"] as const)(
  "refuses a manager changing a report's %s once Employee drops All reports Edit",
  async (field, { orm, seed }) => {
    const ana = await seed.employee({ firstName: "Ana" });
    const ben = await seed.employee({ firstName: "Ben" });
    const carl = await seed.employee({ firstName: "Carl" });
    await seed.manager(ben.id, ana.id);
    await seed.manager(carl.id, ben.id);
    const service = permissionProfileService(orm);
    const { updatedAt } = (await service.readProfiles(ADMIN)).find(
      ({ key }) => key === "EMPLOYEE",
    )!;
    await service.saveProfile(ADMIN, {
      key: "EMPLOYEE",
      updatedAt,
      label: "Employee",
      grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
    });
    const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
    const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"], definitions });
    const employees = employeeServices(orm);

    await expect(
      employees.updateEmployee(ctx, { id: ben.id, [field]: "Changed" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      employees.updateEmployee(ctx, { id: carl.id, [field]: "Changed" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

test("lets an employee change their own first name once Employee drops All reports Edit", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"], definitions });
  const employees = employeeServices(orm);

  await employees.updateEmployee(ctx, { id: ana.id, firstName: "Anna" });

  expect(await employees.readEmployee(OWNER, ana.id)).toMatchObject({ firstName: "Anna" });
});

test("lets a manager change a report's job title again after Reset to built-in", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(carl.id, ana.id);
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  const edited = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });
  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt: edited.updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID,
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"], definitions });
  const employees = employeeServices(orm);

  await employees.updateEmployee(ctx, { id: carl.id, jobTitle: "Lead" });

  expect(await employees.readEmployee(OWNER, carl.id)).toMatchObject({ jobTitle: "Lead" });
});

test("refuses a manager a field outside Employee's narrowed copy", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seed.manager(ben.id, ana.id);
  await seed.builtInProfile({
    key: "EMPLOYEE",
    removed: ["employee.update.reports"],
    added: [
      {
        key: "custom.titles",
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["jobTitle"],
        replaces: "employee.update.reports",
      },
    ],
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"], definitions });

  await expect(
    employeeServices(orm).updateEmployee(ctx, { id: ben.id, firstName: "Benny", jobTitle: "Lead" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change some of these fields.",
    fieldErrors: [{ field: "firstName", code: "not_allowed" }],
  });
});

test("refuses an admin an Admin-only change once Admin is deactivated", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const coworker = await seed.employee({ firstName: "Dan" });
  await permissionProfileService(orm).setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: "1970-01-01T00:00:00.000Z",
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", "ADMIN"], definitions });

  await expect(
    employeeServices(orm).updateEmployee(ctx, { id: coworker.id, jobTitle: "Lead" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You are not allowed to do this." });
});

test("an admin keeps Employee's own changes once Admin is deactivated", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  await permissionProfileService(orm).setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: "1970-01-01T00:00:00.000Z",
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", "ADMIN"], definitions });
  const employees = employeeServices(orm);

  await employees.updateEmployee(ctx, { id: ana.id, firstName: "Anna" });

  expect(await employees.readEmployee(OWNER, ana.id)).toMatchObject({ firstName: "Anna" });
});

test("activating Admin gives an admin's Admin-only change back", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const coworker = await seed.employee({ firstName: "Dan" });
  const service = permissionProfileService(orm);
  const { updatedAt } = await service.setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: "1970-01-01T00:00:00.000Z",
  });
  await service.setProfileActive(ADMIN, { key: "ADMIN", active: true, updatedAt });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", "ADMIN"], definitions });
  const employees = employeeServices(orm);

  await employees.updateEmployee(ctx, { id: coworker.id, jobTitle: "Lead" });

  expect(await employees.readEmployee(OWNER, coworker.id)).toMatchObject({ jobTitle: "Lead" });
});
