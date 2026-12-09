import { ormOf } from "@getbroccoli/sdk/db";

import {
  employeeServices,
  expect,
  finishSelfHostedSetup,
  importServices,
  NO_SETUP_INVITES,
  OWNER,
  owners,
  SETUP_HOLDER,
  SYSTEM,
  test,
} from "#test/support";

import { user } from "../../../core/auth";
import { transactor } from "../../../core/db";
import { createEventBus } from "../../../core/events";
import { createLogger } from "../../../core/logger";

test("finishing an approved empty import with the owner's name adds the owner as the only employee", async ({
  orm,
  seed,
}) => {
  await seed.setupStep("import");
  const imports = importServices(orm);
  await imports.approveImport(SETUP_HOLDER, (await imports.reads.readReview(SETUP_HOLDER)).version);
  const eventBus = createEventBus(createLogger("silent"));
  const peopleAdded: unknown[] = [];
  eventBus.subscribe({
    "imports.people_added": (payload) => {
      peopleAdded.push(payload);
      return Promise.resolve();
    },
  });

  await finishSelfHostedSetup(
    orm,
    { ownerName: { firstName: "First", lastName: "Last" } },
    { transact: transactor(orm, eventBus) },
  );

  const employees = employeeServices(orm);
  const { edges } = await employees.listEmployees(OWNER, {});
  expect(edges).toHaveLength(1);
  const ownerEmployee = edges[0]!.node;
  expect(ownerEmployee).toMatchObject({
    firstName: "First",
    lastName: "Last",
    email: "owner@example.com",
    userId: "setup-owner",
    locationId: null,
  });
  const managers = await employees.readManagers(OWNER, [ownerEmployee.id]);
  expect(managers.get(ownerEmployee.id) ?? null).toBeNull();
  const history = await employees.readEmployeeHistory(OWNER, ownerEmployee.id, {});
  expect(history.edges).toHaveLength(1);
  expect(history.edges[0]!.node).toMatchObject({
    operation: "CREATED",
    cause: { kind: "ADDED_AS_OWNER_AT_SETUP", ref: null },
  });
  expect(await orm.select().from(user)).toMatchObject([{ name: "First Last" }]);
  expect(peopleAdded).toEqual([expect.objectContaining({ ownerEmployeeId: ownerEmployee.id })]);
});

test("finishing an approved empty import without the owner's name takes it from the owner's email", async ({
  orm,
  seed,
  transact,
}) => {
  await seed.setupStep("import");
  const imports = importServices(orm);
  await imports.approveImport(SETUP_HOLDER, (await imports.reads.readReview(SETUP_HOLDER)).version);
  await seed.setupSession({ expiresAt: new Date("2026-01-04T12:00:00Z") });

  await transact((tx) =>
    owners.createOwnerAtSetup(
      SYSTEM,
      tx,
      { token: "setup-token", now: new Date("2026-01-02T12:00:00Z") },
      async () => {
        const owner = { id: "setup-owner", name: "", email: "avery.stone@example.com" };
        await ormOf(tx).insert(user).values(owner);
        return { user: owner };
      },
      imports.addApprovedPeople,
      { ...NO_SETUP_INVITES, linkOrigin: "https://broccoli.example.com" },
    ),
  );

  const { edges } = await employeeServices(orm).listEmployees(OWNER, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toMatchObject({
    firstName: "Avery",
    lastName: "Stone",
    email: "avery.stone@example.com",
    userId: "setup-owner",
  });
});
