import type { Orm } from "@getbroccoli/sdk/db";
import type { DomainEvent } from "@getbroccoli/sdk/events";

import { transactor } from "../../src/core/db";
import { createEventBus } from "../../src/core/events";
import { createLogger } from "../../src/core/logger";

/** Domain events observed by use-case tests after the transaction commits. */
export function domainEvents(orm: Orm) {
  const events: DomainEvent[] = [];
  const eventBus = createEventBus(createLogger("silent"));
  eventBus.subscribe({
    "sandboxes.run_ready": (payload) => {
      events.push({ type: "sandboxes.run_ready", payload });
      return Promise.resolve();
    },
    "sandboxes.run_ended": (payload) => {
      events.push({ type: "sandboxes.run_ended", payload });
      return Promise.resolve();
    },
    "agentAccess.activity_recorded": (payload) => {
      events.push({ type: "agentAccess.activity_recorded", payload });
      return Promise.resolve();
    },
    "agentAccess.connection_changed": (payload) => {
      events.push({ type: "agentAccess.connection_changed", payload });
      return Promise.resolve();
    },
    "tasks.task_created": (payload) => {
      events.push({ type: "tasks.task_created", payload });
      return Promise.resolve();
    },
    "tasks.task_status_changed": (payload) => {
      events.push({ type: "tasks.task_status_changed", payload });
      return Promise.resolve();
    },
    "files.receipt_read": (payload) => {
      events.push({ type: "files.receipt_read", payload });
      return Promise.resolve();
    },
  });
  return { transact: transactor(orm, eventBus), events };
}
