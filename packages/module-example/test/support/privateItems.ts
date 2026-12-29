import { type Orm, sql } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { employeesHandle, recordsHandle, signedIn, type TestSeed } from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";
import { seedItem } from "./seedExample";

/**
 * A manager and their report, who holds Item owner, with the report's unshared and shared items;
 * a colleague who also holds Item owner, a coordinator, an editor of every item, and the owner,
 * who coordinates every item.
 */
export async function privateItems(orm: Orm, seed: TestSeed) {
  const { recordTypes, permissions } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const employeeGrants = permissions.grants!.EMPLOYEE!;
  const grantsOf = (key: string) => permissions.profiles!.find((p) => p.key === key)!.grants;
  const itemOwnerGrants = [...employeeGrants, ...grantsOf("acme.example.ITEM_OWNER")];
  const [manager, report, colleague, coordinator] = await Promise.all([
    seed.employee({ firstName: "Mia" }),
    seed.employee({ firstName: "Rob" }),
    seed.employee({ firstName: "Cal" }),
    seed.employee({ firstName: "Kim" }),
  ]);
  await seed.manager(report.id, manager.id);
  const unshared = await seedItem(orm, {
    reference: "Unshared plan",
    assigneeId: report.id,
    shared: "false",
  });
  const shared = await seedItem(orm, { reference: "Shared plan", assigneeId: report.id });
  return {
    registry: recordTypes,
    employeeGrants,
    itemOwnerGrants,
    managerId: manager.id,
    reportId: report.id,
    unshared,
    shared,
    manager: signedIn(orm, { employeeId: manager.id, grants: employeeGrants }),
    assignee: signedIn(orm, { employeeId: report.id, grants: itemOwnerGrants }),
    colleague: signedIn(orm, { employeeId: colleague.id, grants: itemOwnerGrants }),
    coordinator: signedIn(orm, {
      employeeId: coordinator.id,
      grants: grantsOf("acme.example.COORDINATOR"),
    }),
    /** Not the owner, with plain grants to read and change every field of every item. */
    editor: signedIn(orm, {
      employeeId: null,
      grants: [
        { key: "item.read.all", object: "acme.example.item", actions: ["read"], scope: "all" },
        {
          key: "item.update.all",
          object: "acme.example.item",
          actions: ["update"],
          scope: "all",
          fields: "*",
        },
      ],
    }),
    owner: signedIn(orm, {
      employeeId: null,
      profiles: ["EMPLOYEE", "acme.example.COORDINATOR", "OWNER"],
      definitions: {
        ...PERMISSION_PROFILES,
        "acme.example.COORDINATOR": {
          builtIn: false,
          grants: grantsOf("acme.example.COORDINATOR"),
          operations: [],
        },
      },
    }),
    /** Stores a value straight in the item's `shared` column, as a later change would leave it. */
    setShared: (itemId: string, value: string) =>
      orm.execute(sql`update example_items set shared = ${value} where id = ${itemId}`),
  };
}
