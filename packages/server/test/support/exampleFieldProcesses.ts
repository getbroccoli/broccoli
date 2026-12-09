import { employeeRecordType, eventProcess, taskRecordType } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { EXAMPLE_FIELDS } from "./exampleFieldsModule";
import { loadedExampleFields } from "./loadedExampleFields";

export async function exampleProcessFields(
  orm: Orm,
  fields = EXAMPLE_FIELDS,
): Promise<{
  customFields: Awaited<ReturnType<typeof loadedExampleFields>>;
  recordTypes: RecordTypeRegistry;
}> {
  const customFields = await loadedExampleFields(orm, fields);
  const recordTypes = customFields.addTo({
    employee: employeeRecordType(orm),
    task: taskRecordType(orm),
  });
  return { customFields, recordTypes };
}

export const renewalTrigger = {
  kind: "on_record_date",
  recordType: "employee",
  dateField: "example.renewalDate",
  offset: { amount: -30, unit: "calendar_days" },
  maxDaysLate: 0,
} as const;

export const accountOwner = { kind: "record_employee", field: "example.accountOwner" } as const;

export function accountOwnerProcess() {
  const definition = eventProcess("employees.added");
  definition.steps[0]!.task.assignee = accountOwner;
  return definition;
}

export const notifyAccountOwner = {
  key: "notify_owner",
  kind: "action",
  action: {
    name: "notifications.notify",
    params: { recipient: accountOwner, emailTemplateKey: "tasks.task_assigned" },
  },
} as const;
