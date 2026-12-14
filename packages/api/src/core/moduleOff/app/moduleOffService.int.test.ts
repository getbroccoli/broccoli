import { sql, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { ADMIN, createLogger, EMPLOYEE, expect, test, testTransactor } from "#test/support";

import { createModuleOffService } from "./moduleOffService";

test("lists optional modules in catalogue order with their names, origins and needs", async ({
  orm,
}) => {
  const service = moduleOffService(orm);

  const listed = await service.list(ADMIN);

  expect(listed).toEqual([
    { moduleId: TIME_OFF, name: "Time off", origin: "built_in_module", needs: [], off: null },
    {
      moduleId: "acme.leaveReports",
      name: "Leave reports",
      origin: "agent_built_module",
      needs: [TIME_OFF],
      off: null,
    },
  ]);
});

test("an admin turns off a module and it lists as off", async ({ orm }) => {
  const service = moduleOffService(orm);

  const switched = await service.turnOff(ADMIN, "acme.leaveReports");

  expect(switched).toMatchObject({
    changed: true,
    optionalModule: {
      moduleId: "acme.leaveReports",
      off: {
        cause: "turned_off_by_admin",
        reason: null,
        neededModuleId: null,
        detail: null,
      },
    },
  });
  expect(switched.optionalModule.off?.offAt).toBeInstanceOf(Date);
  expect(await service.list(ADMIN)).toContainEqual(switched.optionalModule);
  const { rows } = await orm.execute(sql`
    select module_id, cause, reason, digest, release, detail from module_off
  `);
  expect(rows).toEqual([
    {
      module_id: "acme.leaveReports",
      cause: "turned_off_by_admin",
      reason: null,
      digest: null,
      release: null,
      detail: null,
    },
  ]);
});

test("refuses to turn off a module an on module needs", async ({ orm }) => {
  const service = moduleOffService(orm);

  await expect(service.turnOff(ADMIN, TIME_OFF)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Time off is needed. Leave reports needs it. Turn off Leave reports first.",
  });
});

test("refuses to turn off a module while a process uses its fields", async ({ orm }) => {
  const moduleId = "acme.leaveReports";
  const service = moduleOffService(orm, (_tx, id) =>
    Promise.resolve(id === moduleId ? ["onboarding"] : []),
  );

  await expect(service.turnOff(ADMIN, moduleId)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Leave reports must stay on while process onboarding uses its fields.",
  });
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test("turns a stopped module on by removing its off row", async ({ orm }) => {
  const service = moduleOffService(orm);
  await orm.execute(sql`
    insert into module_off (module_id, cause, reason, digest, release, detail)
    values ('acme.leaveReports', 'stopped_working', 'sdk_range_unmet',
      ${"sha256:" + "a".repeat(64)}, '1.0', 'SDK_RANGE_UNMET')
  `);

  const switched = await service.turnOn(ADMIN, "acme.leaveReports");

  expect(switched).toMatchObject({
    changed: true,
    optionalModule: { moduleId: "acme.leaveReports", off: null },
  });
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test("refuses to turn on a module that needs an off module", async ({ orm }) => {
  const service = moduleOffService(orm);
  await orm.execute(sql`
    insert into module_off (module_id, cause)
    values (${TIME_OFF}, 'turned_off_by_admin'), ('acme.leaveReports', 'turned_off_by_admin')
  `);

  await expect(service.turnOn(ADMIN, "acme.leaveReports")).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Leave reports needs Time off. Turn on Time off first.",
  });
});

test("lists a module as stopped when a module it needs is off", async ({ orm }) => {
  const service = moduleOffService(orm);
  await orm.execute(sql`
    insert into module_off (module_id, cause) values (${TIME_OFF}, 'turned_off_by_admin')
  `);

  const listed = await service.list(ADMIN);

  expect(listed).toContainEqual({
    moduleId: "acme.leaveReports",
    name: "Leave reports",
    origin: "agent_built_module",
    needs: [TIME_OFF],
    off: {
      cause: "stopped_working",
      reason: "dependency_off",
      neededModuleId: TIME_OFF,
      detail: null,
      offAt: null,
    },
  });
});

test("refuses to switch an unknown module", async ({ orm }) => {
  const service = moduleOffService(orm);

  await expect(service.turnOff(ADMIN, "acme.missing")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "No module has this id.",
  });
});

test("refuses an employee's switch", async ({ orm }) => {
  const service = moduleOffService(orm);

  await expect(service.turnOff(EMPLOYEE, "acme.leaveReports")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });
});

// eslint-disable-next-line broccoli-modules/module-id -- An id in the test catalogue only.
const TIME_OFF = "timeOff";

function moduleOffService(
  orm: Orm,
  processesUsingFieldsOf: (tx: Tx, moduleId: string) => Promise<string[]> = () =>
    Promise.resolve([]),
) {
  const dependencies = {
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    processesUsingFieldsOf,
    catalogue: [
      { moduleId: TIME_OFF, origin: "built_in_module", dependsOn: [] },
      {
        moduleId: "acme.leaveReports",
        origin: "agent_built_module",
        dependsOn: [TIME_OFF, "employees"],
      },
    ] as const,
  };
  return createModuleOffService(dependencies);
}
