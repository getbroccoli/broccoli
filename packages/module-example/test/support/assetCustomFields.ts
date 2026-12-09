import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  createRecordPortService,
  customFieldsService,
  employeesHandle,
  recordsHandle,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

/**
 * The Example module's record types with custom fields loaded, `fields` declared by the module, and
 * the record port over the record types as core wraps them; `moduleProcessUses` use their fields.
 */
export async function assetCustomFields(
  orm: Orm,
  fields: CustomFieldDeclaration[] = [],
  moduleProcessUses: Parameters<typeof customFieldsService>[3] = [],
) {
  const { recordTypes, permissions } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const customFields = customFieldsService(
    orm,
    [{ id: "acme.example", fields }],
    recordTypes,
    moduleProcessUses,
  );
  await customFields.load();
  const withFields = customFields.addTo(recordTypes);
  const ports = createRecordPortService(withFields);
  const grantsOf = (profile: string) =>
    permissions.profiles!.find(({ key }) => key === profile)!.grants;
  return {
    customFields,
    settings: customFields.settings,
    recordTypes: withFields,
    ports,
    grantsOf,
  };
}
