import type { CustomFieldValues } from "@broccoli/sdk/customFields";
import type { Tx } from "@broccoli/sdk/db";
import { employeeNotFound } from "@broccoli/sdk/employees";
import type { FieldChange } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { CustomFields, CustomFieldValueInput } from "../../../core/customFields";
import { employeeFieldValuesRepository, employeeRepository } from "../db";

/**
 * The custom field values to save, when any changed, their history changes and the sensitive
 * fields sent unchanged; read under the row's lock so a concurrent save of other fields is not
 * lost. Refuses an unknown employee.
 */
export async function changeCustomFields(
  ctx: SecurityContext,
  tx: Tx,
  customFields: CustomFields,
  employeeId: string,
  sent: readonly CustomFieldValueInput[],
): Promise<{
  saved: { fields?: CustomFieldValues };
  changes: FieldChange[];
  reasonGuard: string[];
}> {
  if (sent.length === 0) return { saved: {}, changes: [], reasonGuard: [] };
  await employeeRepository(tx).lockByIds([employeeId]);
  const current = (await employeeFieldValuesRepository(tx).find([employeeId])).get(employeeId);
  if (!current) {
    throw employeeNotFound();
  }
  const { values, changes, reasonGuard } = await customFields.change(ctx, tx, {
    recordType: "employee",
    current,
    sent,
  });
  return { saved: changes.length > 0 ? { fields: values } : {}, changes, reasonGuard };
}
