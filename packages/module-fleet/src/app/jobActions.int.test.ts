import { assert } from "vitest";
import type { Orm } from "@broccoli/sdk/db";

import {
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  fleetModule,
  transactor,
  expect,
  recordsHandle,
  seedJob,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { fleetJobs, jobRepository } from "../db";

test("reassigns the driver as a dispatcher and publishes the change after commit", async ({
  orm,
  seed,
}) => {
  const fleet = await jobActions(orm, seed);
  const old = await seed.employee({ firstName: "Jo", lastName: "Cole" });
  const sam = await seed.employee({ firstName: "Sam", lastName: "Hart" });
  const jobId = await seedJob(orm, { reference: "J-1", driverId: old.id });
  await fleet.reassign(jobId, sam.id);
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([{ driverId: sam.id }]);
  expect(await fleet.history(jobId)).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        author: { kind: "SIGNED_IN_USER", id: fleet.dispatcher.user!.userId },
        cause,
        changes: [
          {
            field: "driver",
            oldValue: old.id,
            oldLabel: "Jo Cole",
            newValue: sam.id,
            newLabel: "Sam Hart",
          },
        ],
      },
    },
  ]);
  expect(fleet.events).toEqual([
    { type: "updated", payload: { jobId, fields: ["driver"] }, committedDriver: sam.id },
  ]);
});

test("refuses an employee's change to their own job", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Own", driverId: fleet.employeeId });
  await expect(fleet.reassign(jobId, null, fleet.employee)).rejects.toMatchObject(forbidden);
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([
    { driverId: fleet.employeeId },
  ]);
});

test("refuses an employee's change to their own job to an unknown driver as forbidden", async ({
  orm,
  seed,
}) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Own", driverId: fleet.employeeId });

  await expect
    .soft(fleet.reassign(jobId, missingId, fleet.employee))
    .rejects.toMatchObject(forbidden);
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([
    { driverId: fleet.employeeId },
  ]);
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test("refuses an employee's change to a job without a driver", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Open" });
  await expect(fleet.reassign(jobId, fleet.employeeId, fleet.employee)).rejects.toMatchObject(
    forbidden,
  );
});

test("refuses an employee's change to another driver's job", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Other", driverId: (await seed.employee()).id });
  await expect(fleet.reassign(jobId, fleet.employeeId, fleet.employee)).rejects.toMatchObject(
    forbidden,
  );
});

test("refuses an employee's change to an unknown job as forbidden", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  await expect
    .soft(fleet.reassign(missingId, null, fleet.employee))
    .rejects.toMatchObject(forbidden);
  expect(fleet.events).toEqual([]);
});

test("refuses to reassign an unknown job", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  await expect(fleet.reassign(missingId, null)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such job.",
  });
});

test("refuses an unknown driver", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Open" });
  await expect(fleet.reassign(jobId, missingId)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The driver is not a person in Broccoli.",
  });
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test("refuses an empty driver id when reassigning", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Assigned", driverId: fleet.employeeId });

  await expect.soft(fleet.reassign(jobId, "")).rejects.toMatchObject(invalidDriver);
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([
    { driverId: fleet.employeeId },
  ]);
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test.for([{ driverId: null }, {}])(
  "creates an unassigned job for driver input %j",
  async (driver, { orm, seed }) => {
    const fleet = await jobActions(orm, seed);
    const created = await fleet.create({ reference: "Unassigned", ...driver });
    assert(created);
    expect(await jobRepository(orm).findByIds([created.createdRecord.recordId])).toMatchObject([
      { driverId: null },
    ]);
  },
);

test("refuses an empty driver id when adding a job", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);

  await expect
    .soft(fleet.create({ reference: "New", driverId: "" }))
    .rejects.toMatchObject(invalidDriver);
  expect(await orm.select({ reference: fleetJobs.reference }).from(fleetJobs)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test("keeps history and events empty when the driver stays the same", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  const jobId = await seedJob(orm, { reference: "Same", driverId: fleet.employeeId });
  const before = await jobRepository(orm).findByIds([jobId]);
  await fleet.reassign(jobId, fleet.employeeId);
  expect(await jobRepository(orm).findByIds([jobId])).toEqual(before);
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test("creates a planned job with history and publishes its returned record id", async ({
  orm,
  seed,
}) => {
  const fleet = await jobActions(orm, seed);
  const created = await fleet.create({
    reference: "J-2",
    driverId: fleet.employeeId,
    date: "2026-12-04",
  });
  assert(created);
  const jobId = created.createdRecord.recordId;
  expect(created).toEqual({ createdRecord: { recordType: "acme.fleet.Job", recordId: jobId } });
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([
    { reference: "J-2", status: "planned", date: "2026-12-04", driverId: fleet.employeeId },
  ]);
  expect(await fleet.history(jobId)).toMatchObject([
    { node: { operation: "CREATED", author: { id: fleet.dispatcher.user!.userId }, cause } },
  ]);
  expect(fleet.events).toEqual([{ type: "created", payload: { jobId } }]);
});

test("refuses to create a job for an employee with read access only", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);
  await expect(
    fleet.create({ reference: "Own", driverId: fleet.employeeId }, fleet.employee),
  ).rejects.toMatchObject(forbidden);
  expect(fleet.events).toEqual([]);
});

test("refuses an employee's new job for an unknown driver as forbidden", async ({ orm, seed }) => {
  const fleet = await jobActions(orm, seed);

  await expect
    .soft(fleet.create({ reference: "New", driverId: missingId }, fleet.employee))
    .rejects.toMatchObject(forbidden);
  expect(fleet.events).toEqual([]);
});

const missingId = "00000000-0000-4000-8000-000000000001";
const cause = { kind: "PROCESS_RUN_STEP", ref: "00000000-0000-4000-8000-000000000002/4" } as const;
const forbidden = { code: "FORBIDDEN", message: "You are not allowed to do this." };
const invalidDriver = { code: "INVALID_INPUT", message: "The driver is not a person in Broccoli." };

async function jobActions(orm: Orm, seed: TestSeed) {
  const module = fleetModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const employeeId = (await seed.employee()).id;
  const employee = signedIn(orm, { employeeId, grants: module.permissions.grants!.EMPLOYEE! });
  const profile = module.permissions.profiles!.find(({ key }) => key === "acme.fleet.DISPATCHER")!;
  const dispatcher = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: profile.grants,
  });
  const bus = createEventBus(createLogger("silent"));
  const events: unknown[] = [];
  bus.subscribe({
    "acme.fleet.job_updated": async (payload) => {
      const [job] = await jobRepository(orm).findByIds([payload.jobId]);
      events.push({ type: "updated", payload, committedDriver: job?.driverId });
    },
    "acme.fleet.job_created": (payload) => {
      events.push({ type: "created", payload });
      return Promise.resolve();
    },
  });
  const transact = transactor(orm, bus);
  const run = {
    id: cause.ref.split("/")[0]!,
    recordType: "employee",
    recordId: employeeId,
    subjectEmployeeId: employeeId,
    triggerEvent: null,
  };
  return {
    employeeId,
    dispatcher,
    employee,
    events,
    history: async (id: string) =>
      (
        await recordsHandle(orm, {
          ...module.recordTypes,
          employee: employeeRecordType(orm),
        }).readHistory(SYSTEM, "acme.fleet.Job", id, {})
      ).edges,
    reassign: async (jobId: string, driverId: string | null, author = dispatcher) => {
      const action = module.processActions?.["acme.fleet.reassignJob"];
      assert.isDefined(action, "Fleet must register acme.fleet.reassignJob");
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "save" },
          author,
          cause,
          params: { jobId, driverId },
        }),
      );
    },
    create: async (
      params: { reference: string; date?: string; driverId?: string | null },
      author = dispatcher,
    ) => {
      const action = module.processActions?.["acme.fleet.createJob"];
      assert.isDefined(action, "Fleet must register acme.fleet.createJob");
      expect(action.creates).toBe("acme.fleet.Job");
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "create" },
          author,
          cause,
          params: action.params.parse(params),
        }),
      );
    },
  };
}
