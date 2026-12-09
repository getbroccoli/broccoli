import {
  createRecordHistoryReaderService,
  employeeRecordType,
  employeeServices,
  recordsHandle,
  signedIn,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type Grant } from "@getbroccoli/sdk/security";

import { EXAMPLE_FIELDS, EXAMPLE_GRANTS, EXAMPLE_SALARY } from "./exampleFieldsModule";
import { loadedExampleFields } from "./loadedExampleFields";

export const salary = { fieldId: EXAMPLE_SALARY.id, valueJson: 60000 };
export const salaryRead: Grant = { ...EXAMPLE_GRANTS[0]!, actions: ["read"] };
export const readSelf: Grant = {
  key: "employee.read.self",
  object: "employee",
  actions: ["read"],
  scope: "self",
};

export function adminWith(orm: Orm, grant: Grant) {
  return signedIn(orm, { employeeId: null, grants: [...PERMISSION_PROFILES.ADMIN.grants, grant] });
}

export async function salaryServices(orm: Orm): Promise<{
  customFields: Awaited<ReturnType<typeof loadedExampleFields>>;
  employees: ReturnType<typeof employeeServices>;
  writer: ReturnType<typeof signedIn>;
  reader: ReturnType<typeof createRecordHistoryReaderService>;
  records: ReturnType<typeof recordsHandle>;
}> {
  const customFields = await loadedExampleFields(orm, [...EXAMPLE_FIELDS, EXAMPLE_SALARY]);
  const registry = customFields.addTo({ employee: employeeRecordType(orm) });
  return {
    customFields,
    employees: employeeServices(orm, { customFields }),
    writer: adminWith(orm, EXAMPLE_GRANTS[0]!),
    reader: createRecordHistoryReaderService(orm, registry),
    records: recordsHandle(orm, registry),
  };
}
