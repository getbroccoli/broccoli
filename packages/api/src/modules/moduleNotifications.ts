import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import type { InstanceMailer } from "../core/instance";
import {
  createNotifications,
  type EmailTemplateModule,
  moduleEmailTemplates,
  type NotificationEmailTemplateRegistration,
  type NotificationEmailTemplateRegistrations,
  type NotificationService,
} from "../core/notifications";
import { readableAmong, registrationOf } from "../core/records";
import {
  type ReadOutcomeLabels,
  type ReadTaskDecisionItems,
  taskEmailTemplates,
} from "../core/tasks";
import { collectRegistrations } from "../utils";
import { createNotificationPeopleAdapter } from "./employees";

/** What notifications need from the instance that composes them. */
export interface ModuleNotificationsDependencies {
  core: ModuleDependencies;
  profiles: ProfileDefinitions;
  modules: readonly EmailTemplateModule[];
  recordTypes: RecordTypeRegistry;
  /** Read when sending, as the record types with their custom fields exist after the manifests. */
  allRecordTypes: () => RecordTypeRegistry;
  readMailer: () => Promise<InstanceMailer | null>;
  readCompanyName: () => Promise<string>;
  /** What a task's result codes read as its run's outcome, as the asker's email says them. */
  readOutcomeLabels: ReadOutcomeLabels;
  /** The live item rows of a task, read with the recipient's rights. */
  readTaskDecisionItems: ReadTaskDecisionItems;
}

/**
 * The notifications service and the email templates its notify steps may name: the tasks' own and
 * every module's, each module template read under the recipient's own visibility.
 */
export function createModuleNotifications({
  core,
  profiles,
  modules,
  recordTypes,
  allRecordTypes,
  readMailer,
  readCompanyName,
  readOutcomeLabels,
  readTaskDecisionItems,
}: ModuleNotificationsDependencies): {
  notifications: NotificationService;
  emailTemplates: NotificationEmailTemplateRegistrations;
} {
  const people = createNotificationPeopleAdapter({ orm: core.orm, profiles });
  const emailTemplates = collectRegistrations<NotificationEmailTemplateRegistration<object>>(
    "notification email template",
    [
      taskEmailTemplates({
        orm: core.orm,
        readEmployeeNames: (ids) => people.readEmployeeNames(ids),
        readOutcomeLabels,
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        readTaskDecisionItems,
      }),
      moduleEmailTemplates(modules, {
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        isReadable: async (ctx, recordType, recordId) => {
          const registration = registrationOf(allRecordTypes(), recordType as RecordType);
          return (await readableAmong(ctx, registration, [recordId]))(recordId);
        },
      }),
    ],
  );
  return {
    emailTemplates,
    notifications: createNotifications({
      ...core,
      recordTypes,
      emailTemplates,
      people,
      readMailer,
      readCompanyName,
    }),
  };
}
