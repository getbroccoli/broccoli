import {
  deleteAllEmployees as deleteWorkspace,
  demoService as workspaceDemo,
  permissionProfileService,
} from "@getbroccoli/api/testing";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { sql } from "@getbroccoli/sdk/db";

import { inventoryParts } from "./inventoryParts";

import {
  ADMIN,
  companyService,
  demoFillService,
  demoService,
  EMPLOYEE,
  employeeServices,
  expect,
  instances,
  recordHistory,
  readTermsPolicies,
  readTimeOffTerms,
  readWorkingPatterns,
  setupSteps,
  signedIn,
  storedFileIds,
  taskService,
  test,
  user,
  workingPatternService,
  seedWorkingPattern,
  termsPublishService,
} from "#test/support";

test("exiting the demo restores only the default terms on their seeded week with time off turned off", async ({
  orm,
  seed,
  transact,
}) => {
  await seed.assignment();
  const owner = await seed.owner();
  await companyService(orm).update(owner, { name: "Acme Corp" });
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  await transact((tx) => setupSteps.completeImportStep(owner, tx));
  const termsId = await seed.defaultTermsId();
  expect(await readTermsPolicies(orm, termsId)).toHaveLength(4);
  const patterns = workingPatternService(orm);
  const draft = await patterns.saveWorkingPattern(owner, {
    termsId,
    minutes: [480, 480, 480, 480, 480, 0, 0],
    bankHolidayCalendar: "england_and_wales",
  });
  await termsPublishService(orm).publishTerms(owner, {
    termsId,
    versions: [draft],
    startDate: "2026-11-01",
    owners: [{ termsId }],
  });
  await seedWorkingPattern(orm, { name: "Part-time", minutes: [0, 450, 450, 450, 0, 0, 0] });
  await seed.terms("Scotland");

  await demoService(orm).exitDemo(owner);

  expect(await readTermsPolicies(orm, termsId)).toEqual([]);
  expect(await readTimeOffTerms(orm)).toMatchObject([
    { id: termsId, key: "default_terms", pattern: { name: null } },
  ]);
  expect(await readWorkingPatterns(orm)).toMatchObject([
    {
      name: null,
      versions: [
        {
          status: "published",
          minutes: [450, 450, 450, 450, 450, 0, 0],
          bankHolidayCalendar: "england_and_wales",
        },
      ],
    },
  ]);
});

test("exiting the demo deletes every employee and their avatars and returns to company setup", async ({
  orm,
  seed,
  transact,
}) => {
  const demo = demoService(orm);
  const company = companyService(orm);
  const { listEmployees } = employeeServices(orm);
  await seed.assignment();
  const owner = await seed.owner();
  await company.update(owner, { name: "Acme Corp" });
  const today = parseCalendarDate("2026-10-13")!;
  await transact(await demoFillService(orm).prepareDemoFill(today));
  await transact((tx) => setupSteps.completeImportStep(owner, tx));
  await seed.employee();
  expect((await instances.readInstance(orm)).step).toBe("done");

  const exited = await demo.exitDemo(owner);

  expect(exited).toEqual({ isPresent: false });
  expect((await listEmployees(owner, { first: 100 })).edges).toEqual([]);
  expect(await storedFileIds(orm)).toEqual([]);
  expect(await demo.getDemoData(owner)).toEqual({ isPresent: false });
  expect(await instances.readInstance(orm)).toMatchObject({
    step: "company",
    ownerUserId: owner.user!.userId,
  });
  expect(await company.getCompany(owner)).toMatchObject({ name: "Acme Corp" });
});

test("exiting the demo forgets the demo tasks' history", async ({ orm, seed, transact }) => {
  const owner = await seed.owner();
  await seed.assignment();
  await seed.setupStep("done");
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  const { edges } = await employeeServices(orm).listEmployees(owner, { first: 100 });
  const oliver = edges.find(({ node }) => node.email === "oliver.bennett@example.com")!.node;
  const ctx = signedIn(orm, { employeeId: oliver.id, profiles: ["EMPLOYEE"] });
  const { needsYou } = await taskService(orm).listMyTasks(ctx);
  const taskId = needsYou[0]!.id;
  expect((await recordHistory.read(orm, "task", taskId, { first: 10 })).edges).toHaveLength(1);

  await demoService(orm).exitDemo(owner);

  expect((await recordHistory.read(orm, "task", taskId, { first: 10 })).edges).toEqual([]);
});

test("exiting the demo clears custom profiles and their assignments", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  await seed.assignment();
  await seed.setupStep("done");
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  const { key } = await seed.permissionProfile({ label: "HR" });
  const joined = await seed.user({ email: "hr@example.com", permissionProfiles: [key] });
  await seed.employee({ email: joined.email, userId: joined.id });

  await demoService(orm).exitDemo(owner);

  const profiles = await permissionProfileService(orm).readProfiles(ADMIN);
  expect.soft(profiles.map(({ key }) => key)).toEqual(["EMPLOYEE", "ADMIN", "OWNER"]);
  const users = await orm.select({ id: user.id }).from(user);
  expect(users.map(({ id }) => id)).not.toContain(joined.id);
});

test("refuses a concurrent second exit and keeps the first exit's outcome", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  await seed.assignment();
  await seed.setupStep("done");
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  const demo = demoService(orm);

  const results = await Promise.allSettled([demo.exitDemo(owner), demo.exitDemo(owner)]);

  expect(results.filter(({ status }) => status === "fulfilled")).toEqual([
    { status: "fulfilled", value: { isPresent: false } },
  ]);
  expect(results.filter(({ status }) => status === "rejected")).toMatchObject([
    { reason: { code: "CONFLICT", message: "The instance holds no demo data." } },
  ]);
  expect((await instances.readInstance(orm)).step).toBe("company");
  expect((await employeeServices(orm).listEmployees(owner, {})).edges).toEqual([]);
});

test("refuses to exit before setup is done and keeps the employees", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  await seed.assignment();
  await seed.setupStep("company");
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  const demo = demoService(orm);
  const employees = employeeServices(orm);
  const before = await employees.listEmployees(owner, {});

  await expect(demo.exitDemo(owner)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The instance holds no demo data.",
  });

  expect((await instances.readInstance(orm)).step).toBe("company");
  expect(await employees.listEmployees(owner, {})).toEqual(before);
});

test("refuses to exit without demo data and keeps the completed setup and employee", async ({
  orm,
  seed,
}) => {
  const demo = demoService(orm);
  await seed.assignment();
  const owner = await seed.owner();
  await seed.setupStep("done");
  const employee = await seed.employee();

  await expect(demo.exitDemo(owner)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The instance holds no demo data.",
  });

  expect((await instances.readInstance(orm)).step).toBe("done");
  const { edges } = await employeeServices(orm).listEmployees(owner, { first: 100 });
  expect(edges.map(({ node }) => node)).toEqual([employee]);
});

test("refuses the provisional owner exiting the demo and keeps the demo records", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.demoOwner({ expiresAt: new Date("2026-10-20T12:00:00Z") });
  await transact(await demoFillService(orm).prepareDemoFill(parseCalendarDate("2026-10-13")));
  const demo = demoService(orm);
  const { listEmployees } = employeeServices(orm);
  const employees = await listEmployees(owner, { first: 100 });
  const avatarIds = await storedFileIds(orm);

  await expect(demo.exitDemo(owner)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Exit the demo through setup.",
  });

  expect(await demo.getDemoData(owner)).toEqual({ isPresent: true });
  expect(await listEmployees(owner, { first: 100 })).toEqual(employees);
  expect(await storedFileIds(orm)).toEqual(avatarIds);
  expect((await instances.readInstance(orm)).step).toBe("done");
});

test("refuses an employee exiting the demo", async ({ orm }) => {
  const demo = demoService(orm);

  await expect(demo.exitDemo(EMPLOYEE)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses to reveal demo data status to an employee", async ({ orm }) => {
  const demo = demoService(orm);

  await expect(demo.getDemoData(EMPLOYEE)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("exiting the demo clears Inventory", async ({ orm, seed, transact }) => {
  const owner = await seed.owner();
  await seed.assignment();
  await seed.setupStep("done");
  const { demo, reset } = await inventoryParts(orm);
  await transact(
    await demoFillService(orm, { demoParts: [demo] }).prepareDemoFill(
      parseCalendarDate("2026-10-13"),
    ),
  );
  const before = await orm.execute<{ assets: number }>(
    sql`select count(*)::int as assets from inventory_assets`,
  );
  expect(before.rows[0]?.assets).toBe(30);

  await workspaceDemo(orm, {
    deleteAllEmployees: deleteWorkspace(orm, { resetParts: [reset] }),
  }).exitDemo(owner);

  const after = await orm.execute(sql`
    select
      (select count(*)::int from inventory_assets) as assets,
      (select count(*)::int from inventory_models) as models,
      (select count(*)::int from inventory_holdings) as holdings,
      (select count(*)::int from inventory_assets
        where status = 'ASSIGNED' and holder_id is null) as "assignedWithoutHolder",
      (select last from inventory_tag_counter) as "tagLast",
      (select count(*)::int from inventory_categories) as categories
  `);
  expect(after.rows[0]).toEqual({
    assets: 0,
    models: 0,
    holdings: 0,
    assignedWithoutHolder: 0,
    tagLast: 0,
    categories: 8,
  });
});

test("refuses an admin resetting the workspace", async ({ orm }) => {
  await expect(demoService(orm).exitDemo(ADMIN)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner can do this.",
  });
});
