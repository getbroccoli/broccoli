import { assert } from "vitest";
import type { Orm } from "@broccoli/sdk/db";

import {
  createEventBus,
  createLogger,
  employeesHandle,
  expect,
  fleetModule,
  recordsHandle,
  seedJob,
  signedIn,
  SYSTEM,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { jobRepository } from "../db";

test("the driver sets the job status with their history attribution and a committed status event", async ({
  orm,
  seed,
}) => {
  const fleet = await jobStatusAction(orm, seed);
  const jobId = await seedJob(orm, {
    reference: "J-1",
    driverId: fleet.driverId,
    status: "driving",
  });
  await fleet.setStatus(jobId, "done");
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([{ status: "done" }]);
  expect(await fleet.history(jobId)).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        author: { kind: "SIGNED_IN_USER", id: fleet.author.user!.userId },
        cause,
        changes: [{ field: "status", oldValue: "driving", newValue: "done" }],
      },
    },
  ]);
  expect(fleet.events).toEqual([{ payload: { jobId, fields: ["status"] }, status: "done" }]);
});

test("a dispatcher can set the status of another driver's job", async ({ orm, seed }) => {
  const fleet = await jobStatusAction(orm, seed);
  const dispatcher = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: fleet.dispatcherGrants,
  });
  const jobId = await seedJob(orm, { reference: "J-1", driverId: fleet.driverId });

  await fleet.setStatus(jobId, "driving", dispatcher);

  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([{ status: "driving" }]);
});

test("an employee cannot set the status of a job they cannot read", async ({ orm, seed }) => {
  const fleet = await jobStatusAction(orm, seed);
  const jobId = await seedJob(orm, { reference: "J-1", driverId: (await seed.employee()).id });
  await expect(fleet.setStatus(jobId, "done")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such job.",
  });
  expect(await jobRepository(orm).findByIds([jobId])).toMatchObject([{ status: "planned" }]);
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

test("setting the same status leaves history and events empty", async ({ orm, seed }) => {
  const fleet = await jobStatusAction(orm, seed);
  const jobId = await seedJob(orm, {
    reference: "J-1",
    driverId: fleet.driverId,
    status: "planned",
  });
  await fleet.setStatus(jobId, "planned");
  expect(await fleet.history(jobId)).toEqual([]);
  expect(fleet.events).toEqual([]);
});

const cause = { kind: "PROCESS_RUN_STEP", ref: "00000000-0000-4000-8000-000000000002/2" } as const;
async function jobStatusAction(orm: Orm, seed: TestSeed) {
  const module = fleetModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const driverId = (await seed.employee()).id;
  const author = signedIn(orm, {
    employeeId: driverId,
    grants: module.permissions.grants!.EMPLOYEE!,
  });
  const events: unknown[] = [];
  const bus = createEventBus(createLogger("silent"));
  bus.subscribe({
    "acme.fleet.job_updated": async (payload) => {
      const [job] = await jobRepository(orm).findByIds([payload.jobId]);
      events.push({ payload, status: job?.status });
    },
  });
  const transact = transactor(orm, bus);
  const records = recordsHandle(orm, module.recordTypes);
  return {
    driverId,
    author,
    dispatcherGrants: module.permissions.profiles!.find(
      ({ key }) => key === "acme.fleet.DISPATCHER",
    )!.grants,
    events,
    history: async (jobId: string) =>
      (await records.readHistory(SYSTEM, "acme.fleet.Job", jobId, {})).edges,
    setStatus: async (jobId: string, status: "planned" | "driving" | "done", caller = author) => {
      const action = module.processActions?.["acme.fleet.setJobStatus"];
      assert.isDefined(action, "Fleet must register acme.fleet.setJobStatus");
      const run = {
        id: cause.ref.split("/")[0]!,
        recordType: "acme.fleet.Job",
        recordId: jobId,
        subjectEmployeeId: driverId,
        triggerEvent: null,
      };
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "finish" },
          author: caller,
          cause,
          params: action.params.parse({ jobId, status }),
        }),
      );
    },
  };
}
