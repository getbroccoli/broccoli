# Email people when something happens

Use this to email someone when a record changes, such as "issue assigned → email the assignee", with no task for anyone.

```ts
// src/registrations.ts: add the event beside the template's declarations.
import type {} from "@getbroccoli/sdk/events";

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** An issue got a new assignee; `byEmployeeId` made the change. */
    "acme.issues.issue_assigned": { issueId: string; byEmployeeId: string | null };
  }
}
```

```ts
// src/emailAssignee.ts
import { z } from "zod";
import type { Tx } from "@getbroccoli/sdk/db";
import type {
  EventProcessDeclaration,
  TriggeringEventRegistration,
} from "@getbroccoli/sdk/processes";
import type { RecordProcessCapabilities } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { ISSUE_TYPE, issuesByIds } from "./issueRecordType";

/** Call from the issue type's `fieldSaved` for `assignee`, in the save's transaction, as the guide's record page section shows. */
export function publishIssueAssigned(ctx: SecurityContext, tx: Tx, issueId: string): void {
  tx.publish("acme.issues.issue_assigned", { issueId, byEmployeeId: ctx.user?.employeeId ?? null });
}

/** Ties the event to its issue; the process run keeps the payload, so notify skips `byEmployeeId`. */
export const issueAssigned: TriggeringEventRegistration = {
  recordType: ISSUE_TYPE,
  recordIds: (payload) => [z.object({ issueId: z.string() }).parse(payload).issueId],
  payloadFor: (payload) => payload,
};

/** Emails the new assignee. It opens on its action step, so it has no page and gives no task. */
export const emailAssigneeProcess: EventProcessDeclaration = {
  key: "email-assignee",
  trigger: { kind: "on_event", event: "acme.issues.issue_assigned" },
  subject: { recordType: ISSUE_TYPE },
  steps: [
    {
      key: "email_assignee",
      kind: "action",
      action: {
        name: "notifications.notify",
        params: {
          recipient: { kind: "record_employee", field: "assignee" },
          emailTemplateKey: "acme.issues.assigned_to_you",
        },
      },
    },
  ],
};

/** The issue registration's `processes`: the employee field the step names. */
export const issueProcesses: RecordProcessCapabilities = {
  readSubjects: async (tx, ids) =>
    new Map((await issuesByIds(tx, ids)).map(({ id }) => [id, null])),
  employeeFields: ["assignee"],
  readEmployees: async (tx, id) => {
    const [issue] = await issuesByIds(tx, [id]);
    return issue ? { assignee: issue.assigneeId } : null;
  },
};

// In `create`'s return:
//   triggeringEvents: { "acme.issues.issue_assigned": issueAssigned },
//   processes: [emailAssigneeProcess],
//   emailTemplates: { "acme.issues.assigned_to_you": assignedToYouEmail(orm, employees) },
```

- Write `assignedToYouEmail` as "A module's own email template" in the guide says, on the template's `src/spaceProblemEmail.ts`. Its `recordType` is `ISSUE_TYPE`, the process's subject.
- The type's `fieldSaved(ctx, tx, { field, oldValue, newValue })` runs in the save's transaction: publish there when `field` is `assignee` and `newValue` is not null; an unchanged save calls it not at all.
- Publish only when the assignee changes to someone, never on an unchanged save, or each save emails again.
- The process run starts in the saving transaction, before it commits: if its step throws, the save rolls back. The email itself goes out after the commit.
- Keep `byEmployeeId` in the payload: notify reads it from the process run's payload and emails nobody about their own change. Without it the step's author is Broccoli, so a person who assigns themselves gets the email.
- The action step runs as Broccoli when the process run starts. With no page step, the process run then ends.
- Recipients, empty fields and dropped emails follow "Processes that email people"; read what was sent with `sandbox_mail`.
