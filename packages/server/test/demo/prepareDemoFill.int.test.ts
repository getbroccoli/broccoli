import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import {
  employeeRepository,
  permissionProfileService,
  prepareDemoPeople,
} from "@getbroccoli/api/testing";
import { sql, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";

import { inventoryParts } from "./inventoryParts";

import {
  ADMIN,
  notificationFlow,
  demoFillService,
  demoService,
  employeeServices,
  expect,
  OWNER,
  readAllowances,
  readTermsPolicies,
  storedFileIds,
  signedIn,
  taskService,
  test,
} from "#test/support";

test("fills 40 demo employees with distinct stored avatars", async ({ orm, transact }) => {
  const demo = demoService(orm);
  const { listEmployees } = employeeServices(orm);

  await transact(await demoFillService(orm).prepareDemoFill(today));

  const employees = await listEmployees(OWNER, { first: 100 });
  const avatarIds = employees.edges.map(({ node }) => node.avatarFileId);
  expect(employees.edges).toHaveLength(40);
  expect(new Set(avatarIds).size).toBe(40);
  expect(avatarIds).not.toContain(null);
  expect(avatarIds.toSorted()).toEqual(await storedFileIds(orm));
  expect(await demo.getDemoData(OWNER)).toEqual({ isPresent: true });
  for (const { node: employee } of employees.edges) {
    const history = await employeeServices(orm).readEmployeeHistory(OWNER, employee.id, {});
    expect(history.edges).toHaveLength(1);
    expect(history.edges[0]!.node).toMatchObject({
      operation: "CREATED",
      cause: { kind: "ADDED_WITH_DEMO", ref: null },
    });
  }
});

test("filling the demo links England and Wales terms' time off policies and grants Annual leave", async ({
  orm,
  seed,
  transact,
}) => {
  const termsId = await seed.defaultTermsId();

  await transact(await demoFillService(orm).prepareDemoFill(today));

  const policies = await readTermsPolicies(orm, termsId);
  expect(policies).toHaveLength(4);
  expect(policies).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ typeKey: "annual_leave", entitlementDays: 28 }),
      expect.objectContaining({ typeKey: "sickness", balance: "no_balance" }),
      expect.objectContaining({ typeKey: "family_leave", balance: "no_balance" }),
      expect.objectContaining({ typeKey: "other", balance: "no_balance" }),
    ]),
  );
  const { edges } = await employeeServices(orm).listEmployees(OWNER, { first: 1 });
  expect(await readAllowances(orm, edges[0]!.node.id)).toMatchObject([
    { typeKey: "annual_leave", leaveYearStart: "2026-01-01", leaveYearEnd: "2026-12-31" },
  ]);
});

test("fills a People Partner profile with time off for everyone", async ({ orm, transact }) => {
  await transact(await prepareDemoPeople(today));

  const profiles = await permissionProfileService(orm).readProfiles(OWNER);

  const peoplePartner = profiles.find(({ label }) => label === "People Partner");
  expect(peoplePartner).toMatchObject({
    builtIn: false,
    active: true,
    peopleCount: 0,
    operations: [],
  });
  expect(
    peoplePartner!.grants.map(({ object, actions, scope }) => ({ object, actions, scope })),
  ).toEqual(
    expect.arrayContaining([
      { object: "time_off", actions: ["read", "delete"], scope: "all" },
      { object: "time_off", actions: ["create"], scope: "all" },
      { object: "time_off", actions: ["update"], scope: "all" },
    ]),
  );
});

test("adds nothing when demo data has already been filled", async ({ orm, transact }) => {
  const demo = demoService(orm);
  const { listEmployees } = employeeServices(orm);
  const fill = await demoFillService(orm).prepareDemoFill(today);
  await transact(fill);
  const before = await listEmployees(OWNER, { first: 100 });
  const filesBefore = await storedFileIds(orm);

  await transact(fill);

  expect(await listEmployees(OWNER, { first: 100 })).toEqual(before);
  expect(await storedFileIds(orm)).toEqual(filesBefore);
  expect(await demo.getDemoData(OWNER)).toEqual({ isPresent: true });
});

test("does not fill demo data when a real employee exists", async ({ orm, seed, transact }) => {
  const employee = await seed.employee();
  const demo = demoService(orm);
  const { listEmployees } = employeeServices(orm);

  await transact(await demoFillService(orm).prepareDemoFill(today));

  const employees = await listEmployees(OWNER, { first: 100 });
  expect(employees.edges.map(({ node }) => node)).toEqual([employee]);
  expect(await storedFileIds(orm)).toEqual([]);
  expect(await demo.getDemoData(OWNER)).toEqual({ isPresent: false });
});

test("fills Oliver's tasks with three to do, two of them asking for a result, and two waiting on others", async ({
  orm,
  transact,
}) => {
  await transact(await demoFillService(orm).prepareDemoFill(today));
  const { edges } = await employeeServices(orm).listEmployees(OWNER, { first: 100 });
  const oliver = edges.find(({ node }) => node.email === "oliver.bennett@example.com")!.node;
  const priya = edges.find(({ node }) => node.email === "priya.shah@example.com")!.node;
  const james = edges.find(({ node }) => node.email === "james.whitfield@example.com")!.node;
  const ctx = signedIn(orm, { employeeId: oliver.id, profiles: ["EMPLOYEE"] });

  const tasks = await taskService(orm).listMyTasks(ctx);

  expect(tasks.needsYou).toHaveLength(3);
  expect(tasks.needsYou).toMatchObject([
    {
      title: "Sign James Whitfield's new contract",
      assigneeEmployeeId: oliver.id,
      askedByEmployeeId: priya.id,
      status: "to_do",
      dueDate: "2026-10-11",
      resultForm: null,
    },
    {
      title: "Approve the hiring plan for next quarter",
      assigneeEmployeeId: oliver.id,
      askedByEmployeeId: priya.id,
      status: "to_do",
      dueDate: "2026-10-16",
    },
    {
      title: "Choose the venue for the summer party",
      description: "Four places can take all of us on the last Friday of June.",
      assigneeEmployeeId: oliver.id,
      askedByEmployeeId: james.id,
      status: "to_do",
      dueDate: "2026-10-20",
    },
  ]);
  expect(tasks.needsYou[1]!.resultForm).toMatchObject({
    display: "buttons",
    options: [{ code: "approve" }, { code: "decline" }],
  });
  expect(tasks.needsYou[2]!.resultForm).toMatchObject({
    display: "choices",
    options: [
      { code: "riverside_terrace" },
      { code: "rooftop_bar" },
      { code: "office_garden" },
      { code: "somewhere_else" },
    ],
  });
  expect(tasks.waitingOnOthers).toHaveLength(2);
  expect(tasks.waitingOnOthers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        assigneeEmployeeId: james.id,
        askedByEmployeeId: oliver.id,
        status: "to_do",
        resultForm: null,
      }),
      expect.objectContaining({
        assigneeEmployeeId: priya.id,
        askedByEmployeeId: oliver.id,
        status: "to_do",
        resultForm: null,
      }),
    ]),
  );
});

test("demo tasks queue no notification run even when notifications are on", async ({ orm }) => {
  const notifications = notificationFlow(orm, { today: () => today });
  await notifications.processes.turnOn(ADMIN, "notifications.task_created");
  const { transact, queuedJobs } = notifications;

  await transact(await demoFillService(orm).prepareDemoFill(today));

  expect(queuedJobs).toEqual([]);
  expect(await notifications.processes.listRuns(ADMIN, "notifications.task_created")).toEqual([]);
});

test("ignores profiles returned by a live demo part", async ({ orm, seed, transact }) => {
  const user = await seed.user({ email: "oliver.bennett@example.com" });
  const finance = "acme.expenses.FINANCE";
  let received: readonly Employee[] = [];
  const part = {
    fill: async (_ctx: unknown, tx: Tx, people: readonly Employee[]) => {
      received = people;
      const oliver = people.find(({ email }) => email === user.email)!;
      await employeeRepository(tx).linkUser(oliver.id, user.id);
      return [{ employeeId: oliver.id, profile: finance }];
    },
  };

  await transact(await demoFillService(orm, { demoParts: [part] }).prepareDemoFill(today));

  expect(received).toHaveLength(40);
  expect(received.map(({ email }) => email)).toContain("oliver.bennett@example.com");
  const { rows } = await orm.execute(sql`
    select profile from user_permission_profiles
    where user_id = ${user.id} and profile = ${finance}
  `);
  expect(rows).toEqual([]);
});

test("fills Inventory with models and assets, some handed out", async ({ orm, transact }) => {
  const { demo } = await inventoryParts(orm);
  const london = todayInLondon();

  await transact(await demoFillService(orm, { demoParts: [demo] }).prepareDemoFill(today));

  expect(await inventoryCatalogue(orm, london)).toEqual({
    models: 8,
    assets: 30,
    assigned: 20,
    stock: 9,
    repair: 1,
    openHoldings: 20,
    overdue: 1,
    oliver: 2,
    oliverTitles: "MacBook Pro 14 · 00001|iPhone 15 · 00002",
    places: "London,Manchester",
    assignedAtAPlace: 0,
    stockNowhere: 0,
    fielded: 0,
    supported: 8,
    macbookPrice: "189900",
    tagLast: 30,
    tags: numberedTags(),
  });
  expect(await queuedNotificationJobs(orm)).toEqual([]);
});

const today = parseCalendarDate("2026-10-13")!;

function numberedTags(): string[] {
  return Array.from({ length: 30 }, (_, index) => String(index + 1).padStart(5, "0"));
}

async function inventoryCatalogue(orm: Orm, london: string) {
  const { rows } = await orm.execute<Record<string, unknown>>(sql`
    select
      (select count(*)::int from inventory_models) as models,
      (select count(*)::int from inventory_assets) as assets,
      (select count(*)::int from inventory_assets
        where status = 'ASSIGNED' and location_id is null) as assigned,
      (select count(*)::int from inventory_assets where status = 'IN_STOCK') as stock,
      (select count(*)::int from inventory_assets where status = 'IN_REPAIR') as repair,
      (select count(*)::int from inventory_holdings where until is null) as "openHoldings",
      (select count(*)::int from inventory_assets where return_by < ${london}) as overdue,
      (select count(*)::int from inventory_assets a
        join employees e on e.id = a.holder_id
        where e.email = 'oliver.bennett@example.com') as oliver,
      (select string_agg(a.title, '|' order by a.tag) from inventory_assets a
        join employees e on e.id = a.holder_id
        where e.email = 'oliver.bennett@example.com') as "oliverTitles",
      (select string_agg(distinct l.name, ',' order by l.name) from inventory_assets a
        join locations l on l.id = a.location_id) as places,
      (select count(*)::int from inventory_assets
        where status = 'ASSIGNED' and location_id is not null) as "assignedAtAPlace",
      (select count(*)::int from inventory_assets
        where status <> 'ASSIGNED' and location_id is null) as "stockNowhere",
      (select count(*)::int from inventory_assets where fields <> '{}'::jsonb) as fielded,
      (select count(*)::int from inventory_models
        where support_contact = 'it@example.com') as supported,
      (select purchase_price_minor::text from inventory_assets a
        join inventory_models m on m.id = a.model_id
        where a.tag = '00001') as "macbookPrice",
      (select last from inventory_tag_counter) as "tagLast",
      (select array_agg(tag order by tag) from inventory_assets) as tags
  `);
  return rows[0];
}

async function queuedNotificationJobs(orm: Orm) {
  const present = await orm.execute<{ name: string | null }>(
    sql`select to_regclass('pgboss.job')::text as name`,
  );
  if (present.rows[0]?.name == null) return [];
  const jobs = await orm.execute(
    sql`select name from pgboss.job where name = 'notifications.send'`,
  );
  return jobs.rows;
}
