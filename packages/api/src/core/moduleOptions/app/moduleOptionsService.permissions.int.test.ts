import {
  actingAs,
  ADMIN,
  EMPLOYEE,
  expect,
  moduleOptionsService,
  OWNER,
  signedIn,
  test,
} from "#test/support";

const change = { moduleId: "example", values: { keyPrefix: "BRO" } };

test("an admin, the owner and a holder of a profile the module names change its options", async ({
  orm,
}) => {
  const { service } = await moduleOptionsService(orm);
  const coordinator = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "example.COORDINATOR"],
  });

  for (const [ctx, keyPrefix] of [
    [ADMIN, "ADM"],
    [OWNER, "OWN"],
    [coordinator, "CRD"],
  ] as const) {
    await service.update(ctx, { moduleId: "example", values: { keyPrefix } });
    expect(await service.readerOf("example").read(orm)).toMatchObject({ keyPrefix });
  }
});

test("refuses an employee", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);

  await expect(service.update(EMPLOYEE, change)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't change this module's settings.",
  });
});

test("refuses a holder of another module's profile", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);
  const otherCoordinator = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "other.COORDINATOR"],
  });

  await expect(service.update(otherCoordinator, change)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses an admin acting as an employee", async ({ orm, seed }) => {
  const { service } = await moduleOptionsService(orm);
  const employee = await seed.employee();

  const acting = actingAs(orm, { actor: ADMIN, employeeId: employee.id });

  await expect(service.update(acting, change)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses an admin's agent allowed only to read", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "ADMIN"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });

  await expect(service.update(agent, change)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("an unknown module is not found for an admin and forbidden for an employee", async ({
  orm,
}) => {
  const { service } = await moduleOptionsService(orm);
  const unknown = { moduleId: "missing", values: {} };

  await expect(service.update(ADMIN, unknown)).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(service.update(EMPLOYEE, unknown)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("lists nothing for an employee and the named module for its profile's holder", async ({
  orm,
}) => {
  const { service } = await moduleOptionsService(orm);
  const coordinator = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "example.COORDINATOR"],
  });

  expect(await service.list(EMPLOYEE)).toEqual([]);
  expect((await service.list(coordinator)).map(({ moduleId }) => moduleId)).toEqual(["example"]);
});
