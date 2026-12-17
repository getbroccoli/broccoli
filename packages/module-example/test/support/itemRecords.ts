import type { Orm } from "@getbroccoli/sdk/db";
import {
  assembleProfiles,
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  readProfileDefinitions,
  recordsHandle,
  signedIn,
  transactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

/**
 * The generic records handle over the example module's record types, an admin signed in through
 * the module's profiles, and the item changes the module publishes.
 */
export async function itemRecords(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const profiles = assembleProfiles(
    [
      {
        id: "acme.example",
        permissions: module.permissions,
        objects: ["acme.example.item", "acme.example.asset"],
      },
    ],
    [],
  );
  const definitions = await readProfileDefinitions(orm, profiles);
  const employeeId = (await seed.employee()).id;
  const records = recordsHandle(orm, {
    ...module.recordTypes,
    employee: employeeRecordType(orm),
  });
  const bus = createEventBus(createLogger("silent"));
  const events: unknown[] = [];
  bus.subscribe({
    "acme.example.item_updated": (payload) => {
      events.push(payload);
      return Promise.resolve();
    },
  });
  return {
    records,
    asAdmin: () => signedIn(orm, { employeeId, profiles: ["EMPLOYEE", "ADMIN"], definitions }),
    transact: transactor(orm, bus),
    events,
  };
}
