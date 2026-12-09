import { todayInLondon } from "@broccoli/sdk/dates";
import type { Orm } from "@broccoli/sdk/db";
import type { RecordType } from "@broccoli/sdk/records";
import { PERMISSION_PROFILES } from "@broccoli/sdk/security";

import {
  createNotificationPeopleAdapter,
  createRecordPortService,
  employeeRecordType,
  moduleEmailTemplates,
  notificationFlow,
} from "@broccoli/api/testing";

import { exampleModule } from "../../src";

/** The example module's process actions, with core's notifications, as the app composes them. */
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
  };
}
