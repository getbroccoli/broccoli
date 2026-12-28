import { assert } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import type { DomainEvents } from "@getbroccoli/sdk/events";

import { employeeServices, employeeSetup, expect, OWNER, PNG, test } from "#test/support";
import { transactor } from "../../../core/db";
import { createEventBus } from "../../../core/events";
import { createLogger } from "../../../core/logger";

test("adding a person publishes their id after commit", async ({ orm }) => {
  const { transact, added } = employmentEvents(orm);

  const employee = await employeeServices(orm, { transact }).createEmployee(OWNER, PERSON);

  assert(employee);
  expect(added).toEqual([{ employeeIds: [employee.id] }]);
});

test("an import publishes one batch containing only the people it added", async ({ orm, seed }) => {
  const taken = await seed.employee();
  const { transact, added } = employmentEvents(orm);

  const result = await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [
        PERSON,
        { ...PERSON, email: "second@example.com" },
        { ...PERSON, email: taken.email },
        { ...PERSON, lastName: "" },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  expect(result.created).toBe(2);
  expect(added).toEqual([{ employeeIds: [...result.idsByEmail.values()] }]);
});

test("adding nobody publishes no employee event", async ({ orm, seed }) => {
  await seed.employee(PERSON);
  const { transact, added } = employmentEvents(orm);

  await transact((tx) =>
    employeeSetup.createImportedEmployees(OWNER, tx, [PERSON], { kind: "ADDED_FROM_IMPORT" }),
  );

  expect(added).toEqual([]);
});

test("adding the demo publishes its people once", async ({ orm }) => {
  const { transact, added } = employmentEvents(orm);
  const people = [{ employee: PERSON, avatar: { bytes: PNG, mimeType: "image/png" as const } }];

  await transact((tx) =>
    employeeSetup.createDemoEmployees(OWNER, tx, people, { kind: "ADDED_WITH_DEMO" }),
  );
  await transact((tx) =>
    employeeSetup.createDemoEmployees(OWNER, tx, people, { kind: "ADDED_WITH_DEMO" }),
  );

  const employees = await employeeServices(orm).listEmployees(OWNER, {});
  expect(added).toEqual([{ employeeIds: employees.edges.map(({ node }) => node.id) }]);
});

test("rolling back an import publishes no added employees", async ({ orm }) => {
  const { transact, added } = employmentEvents(orm);

  await expect(
    transact(async (tx) => {
      await employeeSetup.createImportedEmployees(OWNER, tx, [PERSON], {
        kind: "ADDED_FROM_IMPORT",
      });
      throw new Error("Cancel import");
    }),
  ).rejects.toThrow("Cancel import");

  expect(added).toEqual([]);
  expect((await employeeServices(orm).listEmployees(OWNER, {})).edges).toEqual([]);
});

test("changing or clearing a start date publishes the previous and new dates", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const { transact, changed } = employmentEvents(orm);
  const employees = employeeServices(orm, { transact });

  await employees.updateEmployee(OWNER, { id: employee.id, startDate: "2026-10-12" });
  await employees.updateEmployee(OWNER, { id: employee.id, startDate: null });
  await employees.updateEmployee(OWNER, { id: employee.id, startDate: "2026-07-01" });

  expect(changed).toEqual([
    { employeeId: employee.id, previousStartDate: "2025-01-01", startDate: "2026-10-12" },
    { employeeId: employee.id, previousStartDate: "2026-10-12", startDate: null },
    { employeeId: employee.id, previousStartDate: null, startDate: "2026-07-01" },
  ]);
});

test("an unchanged start date or an unrelated edit publishes no start date event", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const { transact, changed } = employmentEvents(orm);
  const employees = employeeServices(orm, { transact });

  await employees.updateEmployee(OWNER, { id: employee.id, startDate: "2025-01-01" });
  await employees.updateEmployee(OWNER, { id: employee.id, firstName: "Robin" });

  expect(changed).toEqual([]);
});

test("changing a manager says who no longer manages whom, once per manager", async ({
  orm,
  seed,
}) => {
  const [mia, noah, ivy] = [await seed.employee(), await seed.employee(), await seed.employee()];
  const [first, second, unmanaged] = [
    await seed.employee(),
    await seed.employee(),
    await seed.employee(),
  ];
  await seed.manager(first.id, mia.id);
  await seed.manager(second.id, noah.id);
  const { transact, managerChanged } = employmentEvents(orm);

  await employeeServices(orm, { transact }).setManagers(OWNER, {
    employeeIds: [first.id, second.id, unmanaged.id],
    managerId: ivy.id,
  });

  expect(managerChanged).toEqual([
    { employeeIds: [first.id], previousManagerId: mia.id },
    { employeeIds: [second.id], previousManagerId: noah.id },
  ]);
});

test("setting the same manager again publishes no manager event", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const employee = await seed.employee();
  await seed.manager(employee.id, manager.id);
  const { transact, managerChanged } = employmentEvents(orm);

  await employeeServices(orm, { transact }).setManagers(OWNER, {
    employeeIds: [employee.id],
    managerId: manager.id,
  });

  expect(managerChanged).toEqual([]);
});

test("deleting a manager says they no longer manage their reports", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const employee = await seed.employee();
  await seed.manager(employee.id, manager.id);
  const { transact, managerChanged } = employmentEvents(orm);

  await employeeServices(orm, { transact }).deleteEmployee(OWNER, { id: manager.id });

  expect(managerChanged).toEqual([{ employeeIds: [employee.id], previousManagerId: manager.id }]);
});

test("publishes the previous and new end dates only when the date changes", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee({ firstName: "Sam" });
  const { transact, endChanged } = employmentEvents(orm);
  const employees = employeeServices(orm, { transact });

  for (const endDate of ["2027-06-30", "2027-06-30", "2027-07-31", null]) {
    await employees.updateEmployee(OWNER, { id, endDate });
  }

  expect(endChanged).toEqual([
    { employeeId: id, previousEndDate: null, endDate: "2027-06-30" },
    { employeeId: id, previousEndDate: "2027-06-30", endDate: "2027-07-31" },
    { employeeId: id, previousEndDate: "2027-07-31", endDate: null },
  ]);
});

const PERSON = { firstName: "Sam", lastName: "Stone", email: "sam@example.com" };

function employmentEvents(orm: Orm) {
  const added: DomainEvents["employees.added"][] = [];
  const changed: DomainEvents["employees.start_date_changed"][] = [];
  const endChanged: DomainEvents["employees.end_date_changed"][] = [];
  const managerChanged: DomainEvents["employees.manager_changed"][] = [];
  const eventBus = createEventBus(createLogger("silent"));
  eventBus.subscribe({
    "employees.added": (event) => {
      added.push(event);
      return Promise.resolve();
    },
    "employees.start_date_changed": (event) => {
      changed.push(event);
      return Promise.resolve();
    },
    "employees.end_date_changed": (event) => {
      endChanged.push(event);
      return Promise.resolve();
    },
    "employees.manager_changed": (event) => {
      managerChanged.push(event);
      return Promise.resolve();
    },
  });
  return { transact: transactor(orm, eventBus), added, changed, endChanged, managerChanged };
}
