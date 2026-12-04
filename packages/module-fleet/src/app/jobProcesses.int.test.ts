import {
  jobRecordType,
  ADMIN,
  calendarDate,
  expect,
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
    recordTypes: { [recordType]: jobRecordType(orm) },
    today: () => calendarDate("2026-12-04"),
  });

  const run = await processes.startRun(ADMIN, { processKey: key, recordId: job });

  expect(run.steps).toMatchObject([{ task: { assigneeEmployeeId: driver.id } }]);
});
