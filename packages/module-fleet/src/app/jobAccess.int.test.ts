import {
  createRecordHistoryReaderService,
  employeesHandle,
  expect,
  fleetModule,
  recordsHandle,
  seedJob,
  signedIn,
  test,
} from "#test/support";

test("only the dispatcher can edit the driver on an employee's job", async ({ orm, seed }) => {
  const { recordTypes, permissions } = fleetModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const driver = await seed.employee();
  const job = await seedJob(orm, { reference: "J-1", driverId: driver.id });
  const employee = signedIn(orm, { employeeId: driver.id, grants: permissions.grants!.EMPLOYEE! });
  const profile = permissions.profiles!.find(({ key }) => key === "acme.fleet.DISPATCHER")!;
  const dispatcher = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: profile.grants,
  });
  const reader = createRecordHistoryReaderService(orm, recordTypes);

  const ownAccess = await reader.readAccess(employee, "acme.fleet.Job", [job]);
  const dispatcherAccess = await reader.readAccess(dispatcher, "acme.fleet.Job", [job]);

  expect(ownAccess.get(job)).toMatchObject({ canUpdate: false, editableFields: [] });
  expect(dispatcherAccess.get(job)).toMatchObject({ canUpdate: true, editableFields: ["driver"] });
});
