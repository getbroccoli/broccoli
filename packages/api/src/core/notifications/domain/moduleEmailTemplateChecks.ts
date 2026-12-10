import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";
import type { ProcessDeclaration } from "@getbroccoli/sdk/processes";

import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";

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
  const declared = modules.flatMap(({ id, recordTypes = {}, emailTemplates = {} }) =>
    Object.entries(emailTemplates).map(([key, template]) => ({ id, recordTypes, key, template })),
  );
  checkEach(declared, ({ id, recordTypes, key, template }) => {
    const refuse = (reason: string) =>
      moduleProblem(id, `notification email template ${key} ${reason}`);
    if (!isNamespacedBy(id, key)) {
      throw refuse(`must be named ${id}.<name>, starting with its module id`);
    }
    if (!Object.hasOwn(recordTypes, template.recordType)) {
      throw refuse(`must be about one of its record types, not ${template.recordType}`);
    }
  });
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
  const steps = modules.flatMap(({ id, emailTemplates = {}, processes = [] }) =>
    processes.flatMap((process) =>
      process.steps.map((step) => ({ id, emailTemplates, process, step })),
    ),
  );
  checkEach(steps, ({ id, emailTemplates, process, step }) => {
    if (step.kind !== "action" || step.action.name !== NOTIFY_ACTION) return;
    const refuse = (reason: string) =>
      moduleProblem(id, `process ${process.key}, step ${step.key} ${reason}`);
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
  });
}
