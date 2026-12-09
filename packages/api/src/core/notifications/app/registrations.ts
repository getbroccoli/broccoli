// What this module adds to core's shared registries.
import type { NotifyOutcome } from "@getbroccoli/sdk/notifications";

/**
 * Who to tell: an employee field of the run's record, such as a task's "assignee", or one of its
 * person-list fields, such as "members".
 */
export interface NotifyParams {
  recipient:
    { kind: "record_employee"; field: string } | { kind: "record_employees"; field: string };
  /** A template a module registered, such as "tasks.task_assigned". */
  emailTemplateKey: string;
}

declare module "@getbroccoli/sdk/processes" {
  interface ProcessActions {
    "notifications.notify": NotifyParams;
  }
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    /** Emails one notification, read as its record is when the job runs. */
    "notifications.send": {
      recipient: { employeeId: string };
      emailTemplateKey: string;
      record: { recordType: string; recordId: string };
      /**
       * The run and step, plus the person for a list: the provider's idempotency key, the same on
       * every retry.
       */
      key: string;
    };
  }
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** One notify step's decision for one person; logged once its run commits. */
    "notifications.notify_decided": {
      runId: string;
      stepKey: string;
      emailTemplateKey: string;
      recipientEmployeeId: string | null;
      outcome: NotifyOutcome;
    };
  }
}
