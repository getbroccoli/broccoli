import type { Orm } from "@getbroccoli/sdk/db";
import { employeesHandle, recordsHandle, signedIn, type TestSeed } from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";
import { seedItem } from "./seedExample";

export const ITEM_TYPE = "acme.example.Item";
export const PDF = Buffer.from("%PDF-1.7\n%%EOF");

/** Two assigned items and the people who may read or change them. */
export async function attachmentItems(orm: Orm, seed: TestSeed) {
  const { recordTypes, permissions } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const employeeGrants = permissions.grants!.EMPLOYEE!;
  const coordinatorGrants = permissions.profiles!.find(
    ({ key }) => key === "acme.example.COORDINATOR",
  )!.grants;
  const [sam, ben, coordinator] = await Promise.all([
    seed.employee(),
    seed.employee(),
    seed.employee(),
  ]);
  const item = await seedItem(orm, { reference: "I-1", assigneeId: sam.id });
  const otherItem = await seedItem(orm, { reference: "I-2", assigneeId: ben.id });
  return {
    registry: recordTypes,
    employeeGrants,
    coordinatorGrants,
    sam: signedIn(orm, { employeeId: sam.id, grants: employeeGrants }),
    ben: signedIn(orm, { employeeId: ben.id, grants: employeeGrants }),
    coordinator: signedIn(orm, { employeeId: coordinator.id, grants: coordinatorGrants }),
    item,
    otherItem,
    input: {
      recordType: ITEM_TYPE,
      recordId: item,
      name: "plan.pdf",
      bytes: PDF,
    } as const,
  };
}
