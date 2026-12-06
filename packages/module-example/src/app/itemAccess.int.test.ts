import {
  createRecordHistoryReaderService,
  employeesHandle,
  expect,
  exampleModule,
  recordsHandle,
  seedItem,
  signedIn,
  test,
} from "#test/support";

test("only the coordinator can edit the assignee on an employee's item", async ({ orm, seed }) => {
  const { recordTypes, permissions } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const assignee = await seed.employee();
  const item = await seedItem(orm, { reference: "I-1", assigneeId: assignee.id });
  const employee = signedIn(orm, {
    employeeId: assignee.id,
    grants: permissions.grants!.EMPLOYEE!,
  });
  const profile = permissions.profiles!.find(({ key }) => key === "acme.example.COORDINATOR")!;
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: profile.grants,
  });
  const reader = createRecordHistoryReaderService(orm, recordTypes);

  const ownAccess = await reader.readAccess(employee, "acme.example.Item", [item]);
  const coordinatorAccess = await reader.readAccess(coordinator, "acme.example.Item", [item]);

  expect(ownAccess.get(item)).toMatchObject({ canUpdate: false, editableFields: [] });
  expect(coordinatorAccess.get(item)).toMatchObject({ canUpdate: true });
});
