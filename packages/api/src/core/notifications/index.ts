import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { NotificationService } from "./app";
import type { BuiltInModuleManifest } from "../moduleManifest";

// Public values.
export { createNotifications, moduleEmailTemplates } from "./app";
export { checkModuleEmailTemplates, checkModuleNotifySteps } from "./domain";

// Public types.
export type {
  NotificationEmailTemplateRegistration,
  NotificationEmailTemplateRegistrations,
  NotificationService,
} from "./app";
export type { EmailTemplateModule } from "./domain";
export type { NotificationPeoplePort } from "./ports";

/** Telling people about their records: the notify action process steps run, and its email. */
export function notificationsModule({
  logger,
  notifications,
}: Pick<ModuleDependencies, "logger"> & {
  notifications: NotificationService;
}): BuiltInModuleManifest {
  return {
    name: "notifications",
    jobs: notifications.jobs,
    events: {
      // Logged once the run commits, never for one a rollback dropped.
      "notifications.notify_decided": (decided) =>
        Promise.resolve(logger.info(decided, "Notify step decided")),
    },
  };
}
