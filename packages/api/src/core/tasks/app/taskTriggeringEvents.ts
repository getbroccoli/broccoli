import type { DomainEvents } from "@getbroccoli/sdk/events";

const TASK_STATUS_OPTIONS = [
  { value: "to_do", label: "To do" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

/**
 * Tasks' events that may start a process on the task, each run keeping the event as it came; the
 * composition gives them to processes.
 */
export const TASK_TRIGGERING_EVENTS = {
  "tasks.task_created": {
    label: "A task is created",
    recordType: "task",
    recordIds: ({ taskId }: DomainEvents["tasks.task_created"]) => [taskId],
    payloadFor: (payload: DomainEvents["tasks.task_created"]) => payload,
  },
  "tasks.task_status_changed": {
    label: "A task's status changes",
    fields: [
      { name: "from", label: "Old status", options: TASK_STATUS_OPTIONS },
      { name: "to", label: "New status", options: TASK_STATUS_OPTIONS },
    ],
    recordType: "task",
    recordIds: ({ taskId }: DomainEvents["tasks.task_status_changed"]) => [taskId],
    payloadFor: (payload: DomainEvents["tasks.task_status_changed"]) => payload,
  },
};
