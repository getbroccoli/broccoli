import {
  employeeServices,
  expect,
  importServices,
  instances,
  systemService,
  test,
} from "#test/support";

import { NO_SETUP_INVITES } from "../../../core/instance";

test("finishing an empty import without the owner's name takes it from the owner's user name", async ({
  orm,
  seed,
}) => {
  await seed.assignment();
  const owner = await seed.owner({ name: "Avery Stone" });
  await seed.setupStep("import");
  const imports = importServices(orm);
  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);

  await systemService(orm).completeSetup(owner, NO_INVITES);

  expect((await instances.readInstance(orm)).step).toBe("done");
  const { edges } = await employeeServices(orm).listEmployees(owner, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toMatchObject({
    firstName: "Avery",
    lastName: "Stone",
    email: "owner@example.com",
    userId: owner.user!.userId,
  });
});

const NO_INVITES = { ...NO_SETUP_INVITES, linkOrigin: "https://broccoli.example.com" };

test("managed setup keeps an existing employee with the owner's email without linking them", async ({
  orm,
  seed,
}) => {
  await seed.assignment();
  const owner = await seed.owner();
  await seed.setupStep("import");
  const imports = importServices(orm);
  await imports.approveImport(owner, (await imports.reads.readReview(owner)).version);
  const employees = employeeServices(orm);
  const existing = await employees.createEmployee(owner, {
    firstName: "Avery",
    lastName: "Stone",
    email: "owner@example.com",
  });

  await systemService(orm).completeSetup(owner, NO_INVITES);

  expect((await instances.readInstance(orm)).step).toBe("done");
  expect((await employees.listEmployees(owner, {})).edges.map(({ node }) => node)).toEqual([
    existing,
  ]);
});
