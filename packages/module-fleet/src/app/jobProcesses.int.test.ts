import { ormOf, sql } from "@broccoli/sdk/db";

import {
  jobRecordType,
  ADMIN,
  calendarDate,
  employeesHandle,
  employeeServices,
  expect,
  expectBlockedBy,
  processService,
  seedJob,
  seedProcess,
  taskStep,
  test,
} from "#test/support";

test("assigns the process task to the job's driver", async ({ orm, seed }) => {
  const driver = await seed.employee();
  const job = await seedJob(orm, { reference: "J-1", date: "2026-12-04", driverId: driver.id });
  const recordType = "acme.fleet.Job";
  const step = taskStep("drive");
  step.task.assignee = { kind: "record_employee", field: "driver" };
  const { key } = await seedProcess(orm, {
    key: "drive_job",
    definition: {
      subject: { recordType },
      trigger: {
        kind: "on_record_date",
        recordType,
        dateField: "date",
        offset: { amount: 0, unit: "calendar_days" },
        maxDaysLate: 0,
      },
      steps: [step],
    },
  });
  const processes = processService(orm, {
    recordTypes: { [recordType]: jobRecordType(orm, employeesHandle(orm)) },
    today: () => calendarDate("2026-12-04"),
  });

  const run = await processes.startRun(ADMIN, { processKey: key, recordId: job });

  expect(run.steps).toMatchObject([{ task: { assigneeEmployeeId: driver.id } }]);
});

test("a scheduled job and deletion of its driver can both finish", async ({
  orm,
  seed,
  transact,
}) => {
  const date = calendarDate("2026-12-04");
  const driver = await seed.employee();
  const job = await seedJob(orm, { reference: "J-1", date, driverId: driver.id });
  const processes = jobRecordType(orm, employeesHandle(orm)).processes!;
  const readStarted = Promise.withResolvers<void>();

  const run = transact(async (tx) => {
    const db = ormOf(tx);
    const dates = await processes.findByDateBetween!(tx, {
      field: "date",
      from: date,
      until: date,
      recordIds: [job],
    });
    expect(dates.get(job)).toBe(date);
    const { rows } = await db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    readStarted.resolve();
    await expectBlockedBy(orm, rows[0]!.pid);
    await db.execute(sql`select 1 from employees where id = ${driver.id} for key share`);
  });
  const deletion = Promise.race([readStarted.promise, run]).then(() =>
    employeeServices(orm).deleteEmployee(ADMIN, { id: driver.id }),
  );
  const results = await Promise.allSettled([run, deletion]);
  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }

  const remaining = await orm.execute(sql`select driver_id from fleet_jobs where id = ${job}`);
  expect(remaining.rows).toEqual([{ driver_id: null }]);
});

test("a date range finds only jobs with a date", async ({ orm, transact }) => {
  const date = calendarDate("2026-12-04");
  const dated = await seedJob(orm, { reference: "J-1", date });
  await seedJob(orm, { reference: "J-2", date: null });
  const processes = jobRecordType(orm, employeesHandle(orm)).processes!;

  const dates = await transact((tx) =>
    processes.findByDateBetween!(tx, { field: "date", from: date, until: date }),
  );

  expect(dates).toEqual(new Map([[dated, date]]));
});
