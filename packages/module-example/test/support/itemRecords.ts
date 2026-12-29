import type { Orm } from "@getbroccoli/sdk/db";
import {
  assembleProfiles,
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  locationRecordType,
  readProfileDefinitions,
  recordsHandle,
  signedIn,
  transactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { exampleModule, ITEM_SHARED_VALUES } from "../../src";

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
  const profiles = exampleProfiles(module);
  const definitions = await readProfileDefinitions(orm, profiles);
  const employeeId = (await seed.employee()).id;
  const records = recordsHandle(orm, {
    ...module.recordTypes,
    employee: employeeRecordType(orm),
    location: locationRecordType(orm),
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

/** The example module's profiles as the build assembles them: the item's own fields and its `shared` property registered. */
export function exampleProfiles(module: ReturnType<typeof exampleModule.create>) {
  const object = "acme.example.item" as const;
  const fields = (module.recordTypes["acme.example.Item"]?.port?.fields ?? []).map(({ name }) => ({
    id: name,
    module: "acme.example",
    object,
    sensitive: false,
  }));
  return assembleProfiles(
    [
      {
        id: "acme.example",
        permissions: module.permissions,
        objects: [object, "acme.example.asset"],
        properties: { [object]: { name: "shared", values: ITEM_SHARED_VALUES } },
      },
    ],
    fields,
  );
}
