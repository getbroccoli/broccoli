import { sql } from "drizzle-orm";
import { ormOf } from "@broccoli/sdk/db";

import {
  employeeServices,
  importSourceValues,
  expect,
  importServices,
  EMPLOYEE,
  OWNER,
  test,
  systemService,
  instances,
} from "#test/support";

import { NO_SETUP_INVITES } from "../../../core/instance";

test.for([
  { mode: "managed", step: "ready" },
  { mode: "self-hosted", step: "ready" },
] as const)(
  "approving on a $mode instance with an owner moves setup to $step and creates employees when setup finishes",
  async ({ mode, step }, { orm, seed }) => {
    if (mode === "managed") await seed.assignment();
    const owner = await seed.owner();
    await seed.setupStep("import");
    const source = await seed.importSource();
    const avery = {
      firstName: "Avery",
      lastName: "Stone",
      email: "avery@example.com",
      jobTitle: "Designer",
    };
    const robin = { firstName: "Robin", lastName: "Reed", email: "robin@example.com" };
    await seed.importEmployees(source.id, [avery, robin]);
    const imports = importServices(orm);
    const review = (await imports.reads.readReview(owner)).listEmployees({});

    await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);

    expect((await instances.readInstance(orm)).step).toBe(step);
    expect((await employeeServices(orm).listEmployees(owner, {})).edges).toEqual([]);
    await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);
    const employees = await employeeServices(orm).listEmployees(OWNER, { first: 100 });
    expect(employees.edges.map(({ node }) => node)).toEqual(
      expect.arrayContaining([expect.objectContaining(avery), expect.objectContaining(robin)]),
    );
    expect(employees.edges).toHaveLength(2);
    expect((await imports.reads.listSources(owner)).map(importSourceValues)).toEqual([
      importSourceValues(source),
    ]);
    expect((await imports.reads.readReview(owner)).listEmployees({})).toEqual(review);
  },
);

test("finishing an approved import adds exactly the ready import employees the review counts", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  const avery = { firstName: "Avery", lastName: "Stone", email: "avery@example.com" };
  const robin = { firstName: "Robin", lastName: "Reed", email: "robin@example.com" };
  await seed.importEmployees(source.id, [avery, robin]);
  const employees = employeeServices(orm);
  const existing = await employees.createEmployee(owner, avery);
  const imports = importServices(orm);
  const review = await imports.reads.readReview(owner);
  expect(review.readyEmployees).toHaveLength(1);

  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);
  await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);

  const approved = await employees.listEmployees(owner, {});
  expect(approved.edges.map(({ node }) => node)).toEqual([
    existing,
    expect.objectContaining(robin),
  ]);
});

test("finishing an approved import whose only record is not ready adds just the owner and keeps the record", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  const records = await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: null, email: "avery@example.com" },
  ]);
  const imports = importServices(orm);

  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);
  await systemService(orm).completeSetup(owner, {
    ...SETUP_WITHOUT_INVITES,
    ownerName: { firstName: "First", lastName: "Last" },
  });

  const employees = await employeeServices(orm).listEmployees(OWNER, { first: 100 });
  expect(employees.edges).toHaveLength(1);
  expect(employees.edges[0]!.node).toMatchObject({
    firstName: "First",
    lastName: "Last",
    email: owner.user!.email,
  });
  expect(
    (await imports.reads.listEmployeeRecords(OWNER, { sourceId: source.id })).edges.map(
      ({ node }) => node,
    ),
  ).toEqual(records);
  expect((await imports.reads.listSources(owner)).map(importSourceValues)).toEqual([
    importSourceValues(source),
  ]);
});

test("approving twice creates the employees once", async ({ orm, seed }) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [{}]);
  const imports = importServices(orm);
  const employees = employeeServices(orm);
  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);
  await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);
  const first = await employees.listEmployees(OWNER, { first: 100 });
  expect(first.edges).toHaveLength(1);

  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);

  expect(await employees.listEmployees(OWNER, { first: 100 })).toEqual(first);
});

test("two concurrent approves create the employees once", async ({ orm, seed }) => {
  await seed.assignment();
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  const [record] = await seed.importEmployees(source.id, [{}]);
  const imports = importServices(orm);

  await Promise.all([
    imports.approveImport(owner, (await imports.reads.readReview(owner)).version),
    imports.approveImport(owner, (await imports.reads.readReview(owner)).version),
  ]);

  expect((await instances.readInstance(orm)).step).toBe("ready");
  await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);
  const employees = await employeeServices(orm).listEmployees(OWNER, { first: 100 });
  expect(employees.edges.map(({ node }) => node.email)).toEqual([record!.email]);
});

test.for(["skipped", "company"] as const)(
  "approving at the %s step creates nothing and leaves setup unchanged",
  async (step, { orm, seed }) => {
    const owner = await seed.owner();
    await seed.setupStep(step === "skipped" ? "import" : "company");
    const source = await seed.importSource();
    await seed.importEmployees(source.id, [{}]);
    const imports = importServices(orm);
    if (step === "skipped") await imports.startDemo(owner);
    const employees = employeeServices(orm);
    const before = await employees.listEmployees(OWNER, { first: 100 });

    await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);

    expect((await instances.readInstance(orm)).step).toBe(step === "skipped" ? "done" : "company");
    expect(await employees.listEmployees(OWNER, { first: 100 })).toEqual(before);
  },
);

test("refuses an employee approving the import", async ({ orm, seed }) => {
  await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [{}]);
  const imports = importServices(orm);

  await expect(imports.approveImport(EMPLOYEE, "any-version")).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect((await employeeServices(orm).listEmployees(OWNER, { first: 100 })).edges).toEqual([]);
});

test("refuses approval while a file is mapping without advancing setup", async ({ orm, seed }) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  const records = await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: "Stone" },
  ]);
  await seed.fileSource({ content: "Name\nRobin Reed" });
  const imports = importServices(orm);

  await expect(
    imports.approveImport(owner, (await imports.reads.readReview(owner)).version),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Files are still being read.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect((await employeeServices(orm).listEmployees(OWNER, {})).edges).toEqual([]);
  expect(
    (await imports.reads.listEmployeeRecords(OWNER, { sourceId: source.id })).edges.map(
      ({ node }) => node,
    ),
  ).toEqual(records);
});

test("approves available records when a failed file is present", async ({ orm, seed }) => {
  await seed.assignment();
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com" },
  ]);
  await seed.fileSource({ content: "Name\nRobin Reed", status: "failed", failure: "unavailable" });
  const imports = importServices(orm);

  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);

  expect((await instances.readInstance(orm)).step).toBe("ready");
  await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);
  expect(
    (await employeeServices(orm).listEmployees(OWNER, {})).edges.map(({ node }) => node),
  ).toMatchObject([{ firstName: "Avery", lastName: "Stone", email: "avery@example.com" }]);
});

test("waits for an uncommitted upload before refusing approval", async ({
  orm,
  seed,
  fakeDecisions: fake,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const inserted = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  const imports = importServices(orm, {
    decisions: fake.decisions,
    jobs: {
      send: async (tx) => {
        const { rows } = await ormOf(tx).execute<{ pid: number }>(
          sql`select pg_backend_pid() as pid`,
        );
        inserted.resolve(rows[0]!.pid);
        await release.promise;
      },
    },
  });
  const upload = imports.files.uploadFile(owner, {
    name: "staff.csv",
    bytes: Buffer.from("Name\nAvery Stone"),
  });
  const blockingPid = await inserted.promise;
  let approvalSettled = false;
  const approval = Promise.allSettled([
    imports.approveImport(owner, (await imports.reads.readReview(owner)).version),
  ]).then((results) => {
    approvalSettled = true;
    return results;
  });

  try {
    await expect
      .poll(async () => {
        const { rows } = await orm.execute<{ waiting: boolean }>(sql`
        select exists (
          select from pg_stat_activity
          where datname = current_database()
            and ${blockingPid} = any(pg_blocking_pids(pid))
        ) as waiting
      `);
        return approvalSettled || rows[0]!.waiting;
      })
      .toBe(true);
    expect(approvalSettled).toBe(false);
  } finally {
    release.resolve();
    await upload;
    await approval;
  }

  expect(await approval).toMatchObject([{ status: "rejected", reason: { code: "CONFLICT" } }]);
  expect((await instances.readInstance(orm)).step).toBe("import");
  expect((await employeeServices(orm).listEmployees(OWNER, {})).edges).toEqual([]);
});

test("approves one employee per group with picked and typed values, excluding left-out and incomplete groups", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const slack = await seed.importSource();
  const file = await seed.fileSource({ content: "x", status: "mapped" });
  const [member] = await seed.importEmployees(slack.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com", jobTitle: "Engineer" },
  ]);
  await seed.importEmployees(file.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com", jobTitle: "Designer" },
    { email: "leftout@example.com" },
    { lastName: null },
  ]);
  const imports = importServices(orm);
  await imports.choices.chooseEmployeeValue(owner, {
    key: "avery@example.com",
    field: "jobTitle",
    choice: { recordId: member!.id },
  });
  await imports.choices.chooseEmployeeValue(owner, {
    key: "avery@example.com",
    field: "firstName",
    choice: { value: "Robin" },
  });
  await imports.choices.setLeftOut(owner, { key: "leftout@example.com", leftOut: true });
  const review = (await imports.reads.readReview(owner)).listEmployees({});

  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);
  await systemService(orm).completeSetup(owner, SETUP_WITHOUT_INVITES);

  const employees = await employeeServices(orm).listEmployees(OWNER, {});
  expect(employees.edges.map(({ node }) => node)).toMatchObject([
    { firstName: "Robin", lastName: "Stone", email: "avery@example.com", jobTitle: "Engineer" },
  ]);
  expect((await imports.reads.readReview(owner)).listEmployees({})).toEqual(review);
});

test("refuses a conditional approval when the review has ready people and keeps setup at import", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com" },
  ]);
  const imports = importServices(orm);

  await expect(
    imports.approveImport(
      owner,
      (await imports.reads.readReview(owner)).version,
      "WITHOUT_READY_PEOPLE",
    ),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Your import has people to review.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect((await employeeServices(orm).listEmployees(OWNER, {})).edges).toEqual([]);
});

test("approves an empty import under the condition that it has no ready people", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const imports = importServices(orm);

  await imports.approveImport(
    owner,
    (await imports.reads.readReview(owner)).version,
    "WITHOUT_READY_PEOPLE",
  );

  expect((await instances.readInstance(orm)).step).toBe("ready");
});

const SETUP_WITHOUT_INVITES = {
  ...NO_SETUP_INVITES,
  linkOrigin: "https://broccoli.example.com",
};
