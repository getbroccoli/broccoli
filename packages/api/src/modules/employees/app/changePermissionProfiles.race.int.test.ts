import {
  ADMIN,
  employeeServices,
  expect,
  lockWait,
  permissionProfileService,
  test,
} from "#test/support";
import { permissionProfileRepository } from "../../../core/security";

test("refuses deleting a profile when giving it to many takes the lock first", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const service = permissionProfileService(orm);
  const remove = service.deleteProfile.bind(service);
  const wait = lockWait(orm);
  const employees = employeeServices(orm, { transact: wait.beforeCommit(transact) });

  const [gave, deleted] = await wait.during(
    employees.changePermissionProfiles(ADMIN, { employeeIds: [ana.id], give: [key], remove: [] }),
    () => remove(ADMIN, { key }),
  );

  expect(gave).toMatchObject({ status: "fulfilled" });
  expect(deleted).toMatchObject({
    status: "rejected",
    reason: { code: "CONFLICT", message: "Remove it from 1 person first" },
  });
  expect(await employees.readPermissionProfiles(ADMIN, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", key]]]),
  );
});

test("refuses giving a profile to many when its deletion takes the lock first", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const wait = lockWait(orm);
  const service = permissionProfileService(orm, { transact: wait.beforeCommit(transact) });
  const employees = employeeServices(orm);

  const [deleted, gave] = await wait.during(service.deleteProfile(ADMIN, { key }), () =>
    employees.changePermissionProfiles(ADMIN, { employeeIds: [ana.id], give: [key], remove: [] }),
  );

  expect(deleted).toEqual({ status: "fulfilled", value: { key } });
  expect(gave).toMatchObject({
    status: "rejected",
    reason: {
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "profiles", code: "not_assignable" }],
    },
  });
  expect(await permissionProfileRepository(orm).findProfiles([anaUser.id])).toEqual(
    new Map([[anaUser.id, ["ADMIN"]]]),
  );
});
