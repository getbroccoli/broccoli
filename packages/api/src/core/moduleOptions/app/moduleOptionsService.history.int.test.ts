import {
  actingAs,
  ADMIN,
  EMPLOYEE,
  expect,
  moduleOptionsService,
  signedIn,
  test,
} from "#test/support";

test("a change appends one line with the old and new value of each changed option", async ({
  orm,
}) => {
  const { service, history } = await moduleOptionsService(orm);

  await service.update(ADMIN, {
    moduleId: "example",
    values: { keyPrefix: "BRO", startNumber: 400 },
  });

  const { edges } = await history.readHistory(ADMIN, "module_options", "example", {});
  expect(edges).toMatchObject([
    {
      node: {
        recordId: "example",
        operation: "UPDATED",
        author: { kind: "SIGNED_IN_USER", id: ADMIN.user!.userId },
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [
          { field: "keyPrefix", oldValue: "ISS", newValue: "BRO" },
          { field: "startNumber", oldValue: "1", newValue: "400" },
        ],
      },
    },
  ]);
});

test("a change that changes nothing, and a refused one, append no line", async ({ orm }) => {
  const { service, history } = await moduleOptionsService(orm);
  await service.update(ADMIN, { moduleId: "example", values: { startNumber: 400 } });

  await service.update(ADMIN, { moduleId: "example", values: { startNumber: 400 } });
  await service.update(ADMIN, { moduleId: "example", values: { startNumber: 3 } }).catch(() => {});

  const { edges } = await history.readHistory(ADMIN, "module_options", "example", {});
  expect(edges).toHaveLength(1);
});

test("a change through an agent names the person's agent as its author", async ({ orm }) => {
  const { service, history } = await moduleOptionsService(orm);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "ADMIN"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read", "broccoli:write"] },
  });

  await service.update(agent, { moduleId: "example", values: { keyPrefix: "BRO" } });

  const { edges } = await history.readHistory(ADMIN, "module_options", "example", {});
  expect(edges).toMatchObject([
    { node: { author: { kind: "CONNECTED_AGENT", id: agent.user!.userId } } },
  ]);
});

test("a change while acting as an admin employee names the signed-in user", async ({
  orm,
  seed,
}) => {
  const { service, history } = await moduleOptionsService(orm);
  const employee = await seed.employee();
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId: employee.id,
    profiles: ["EMPLOYEE", "ADMIN"],
  });

  await service.update(acting, { moduleId: "example", values: { keyPrefix: "BRO" } });

  const { edges } = await history.readHistory(ADMIN, "module_options", "example", {});
  expect(edges).toMatchObject([{ node: { author: { id: ADMIN.user!.userId } } }]);
});

test("the history is readable by the profile the module names and refused to an employee", async ({
  orm,
}) => {
  const { history } = await moduleOptionsService(orm);
  const coordinator = signedIn(orm, {
    employeeId: null,
    profiles: ["EMPLOYEE", "example.COORDINATOR"],
  });

  const read = await history.readHistory(coordinator, "module_options", "example", {});

  expect(read.edges).toEqual([]);
  await expect(
    history.readHistory(EMPLOYEE, "module_options", "example", {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("the module's options are editable for whoever may change them", async ({ orm }) => {
  const { history } = await moduleOptionsService(orm);

  const access = async (ctx: typeof ADMIN) =>
    (await history.readAccess(ctx, "module_options", ["example"])).get("example");

  expect(await access(ADMIN)).toEqual({
    canUpdate: true,
    canDelete: false,
    editableFields: ["valuesJson"],
  });
  expect(await access(EMPLOYEE)).toMatchObject({ canUpdate: false });
});
