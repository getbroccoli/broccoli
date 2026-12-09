import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";
import type { ProcessDeclaration } from "@getbroccoli/sdk/processes";

import { isNamespacedBy } from "../../../utils";

/** The action a process step sends an email with. */
const NOTIFY_ACTION = "notifications.notify";

/** A module as the template and notify step checks read it. */
export interface EmailTemplateModule {
  id: string;
  recordTypes?: Readonly<Record<string, unknown>>;
  processes?: readonly ProcessDeclaration[];
  emailTemplates?: Readonly<Record<string, NotificationEmailTemplate<unknown>>>;
}

/**
 * Refuses, naming the module and the key, a template whose key its module does not namespace or
 * whose record type the module does not register, so a module cannot shadow a core email.
 */
export function checkModuleEmailTemplates(modules: readonly EmailTemplateModule[]): void {
  for (const { id, recordTypes = {}, emailTemplates = {} } of modules) {
    for (const [key, template] of Object.entries(emailTemplates)) {
      const refuse = (reason: string) =>
        new Error(`Module ${id}: notification email template ${key} ${reason}.`);
      if (!isNamespacedBy(id, key)) {
        throw refuse(`must be named ${id}.<name>, starting with its module id`);
      }
      if (!Object.hasOwn(recordTypes, template.recordType)) {
        throw refuse(`must be about one of its record types, not ${template.recordType}`);
      }
    }
  }
}

/**
 * Refuses, naming the module, its process and step, a notify step that names another module's or
 * core's email, a key picked at run time, an unregistered key, or a template about another record
 * type than the process's, so a run cannot send an email a module never declared.
 */
export function checkModuleNotifySteps(
  modules: readonly EmailTemplateModule[],
  registered: Readonly<Record<string, unknown>>,
): void {
  for (const { id, emailTemplates = {}, processes = [] } of modules) {
    for (const process of processes) {
      for (const step of process.steps) {
        if (step.kind !== "action" || step.action.name !== NOTIFY_ACTION) continue;
        const refuse = (reason: string) =>
          new Error(`Module ${id}: process ${process.key}, step ${step.key} ${reason}.`);
        const key = step.action.params.emailTemplateKey;
        if (typeof key !== "string") {
          throw refuse(`names its email template as not a literal key`);
        }
        if (!isNamespacedBy(id, key)) {
          throw refuse(`names email template ${key}, which its module does not own`);
        }
        if (!Object.hasOwn(registered, key)) {
          throw refuse(`names email template ${key}, which no module registers`);
        }
        if (emailTemplates[key]?.recordType !== process.subject?.recordType) {
          throw refuse(`names email template ${key}, which is about another record type`);
        }
      }
    }
  }
}
