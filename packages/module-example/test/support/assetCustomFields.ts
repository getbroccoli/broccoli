import type { CustomFieldDeclaration } from "@broccoli/sdk/customFields";
import type { Orm } from "@broccoli/sdk/db";
import {
  createRecordPortService,
  customFieldsService,
  employeesHandle,
  recordsHandle,
} from "@broccoli/api/testing";

import { exampleModule } from "../../src";

/**
 * The Example module's record types with custom fields loaded, `fields` declared by the module, and
 * the record port over the record types as core wraps them.
 */
export async function assetCustomFields(orm: Orm, fields: CustomFieldDeclaration[] = []) {
  const { recordTypes, permissions } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const customFields = customFieldsService(orm, [{ id: "acme.example", fields }], recordTypes);
  await customFields.load();
  const ports = createRecordPortService(customFields.addTo(recordTypes));
  const grantsOf = (profile: string) =>
    permissions.profiles!.find(({ key }) => key === profile)!.grants;
  return { customFields, settings: customFields.settings, ports, grantsOf };
}
