import type { NotificationEmailTemplate } from "@broccoli/sdk/notifications";
import type { SecurityContext } from "@broccoli/sdk/security";

import { type EmailTemplateModule, moduleEmailContent } from "../domain";
import type {
  NotificationEmailTemplateRegistration,
  NotificationEmailTemplateRegistrations,
} from "./notifications";

/** How core reads who may get a module's email. */
export interface ModuleEmailTemplateReaders {
  /** The recipient's own security context; null when they have no user. */
  readRecipientSecurity(employeeId: string): Promise<SecurityContext | null>;
  /** Whether the recipient may read the record, by the rule its history uses. */
  isReadable(ctx: SecurityContext, recordType: string, recordId: string): Promise<boolean>;
}

/**
 * Every module's email templates as the registrations notify steps name, each read under the
 * recipient's own visibility, so a module's `readValues` never sees a record they cannot read.
 */
export function moduleEmailTemplates(
  modules: readonly EmailTemplateModule[],
  readers: ModuleEmailTemplateReaders,
): NotificationEmailTemplateRegistrations {
  const entries = modules.flatMap(({ emailTemplates = {} }) =>
    Object.entries(emailTemplates).map(
      ([key, template]) => [key, registrationOf(key, template, readers)] as const,
    ),
  );
  return Object.fromEntries(entries);
}

/** One module's template as a registration: its key names it, and its reader runs only if allowed. */
function registrationOf(
  key: string,
  template: NotificationEmailTemplate<unknown>,
  readers: ModuleEmailTemplateReaders,
): NotificationEmailTemplateRegistration<unknown> {
  return {
    template: {
      name: key,
      render: (values) => {
        // The module's render gets its own copy, so it cannot overwrite the context core writes.
        const context = { ...values };
        return moduleEmailContent(template.render({ ...values }), context);
      },
    },
    async readValues(recordId, recipientEmployeeId, recordType) {
      if (recordType !== template.recordType) return null;
      const recipient = await readers.readRecipientSecurity(recipientEmployeeId);
      if (!recipient) return null;
      if (!(await readers.isReadable(recipient, recordType, recordId))) return null;
      return template.readValues(recipient, recordId);
    },
  };
}
