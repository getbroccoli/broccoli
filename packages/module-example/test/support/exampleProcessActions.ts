import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  createNotificationPeopleAdapter,
  createRecordPortService,
  employeeRecordType,
  moduleEmailTemplates,
  notificationFlow,
  recordProcessActions,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

/** Core registers this action for every module's processes; these checks only compose it, never run it. */
const unwiredSetFields = () =>
  Promise.reject(new Error("This action set stores no custom fields."));

/** The example module's process actions, with core's notifications and record action, as the app composes them. */
export function exampleProcessActions(orm: Orm, example: ReturnType<typeof exampleModule.create>) {
  const recordTypes = { ...example.recordTypes, employee: employeeRecordType(orm) };
  const people = createNotificationPeopleAdapter({ orm, profiles: PERMISSION_PROFILES });
  const ports = createRecordPortService(recordTypes);
  const emailTemplates = moduleEmailTemplates(
    [{ id: exampleModule.id, emailTemplates: example.emailTemplates }],
    {
      readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
      isReadable: async (ctx, recordType, recordId) =>
        (await ports.readRecordsByIds(ctx, recordType as RecordType, [recordId])).length > 0,
    },
  );
  return {
    ...example.processActions,
    ...notificationFlow(orm, { today: todayInLondon, recordTypes, emailTemplates }).notifications
      .actions,
    ...recordProcessActions({ setFields: unwiredSetFields, recordTypes }),
  };
}
