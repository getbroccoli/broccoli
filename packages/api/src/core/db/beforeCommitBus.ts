import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";
import type { PublishedEvent } from "@getbroccoli/sdk/events";

/**
 * Hands each transaction's events to the modules that must react in the same transaction, such as
 * processes starting their runs, so the reaction commits with the change or not at all. Reads the
 * module handlers once per delivery.
 */
export interface BeforeCommitBus {
  subscribe(handler: BeforeCommitHandler): void;
  /** Runs each subscribed handler in turn on the events; the first failure is thrown. */
  deliver(tx: Tx, events: readonly PublishedEvent[]): Promise<void>;
}

export function createBeforeCommitBus(
  moduleHandlers: () => readonly BeforeCommitHandler[] = () => [],
): BeforeCommitBus {
  const handlers: BeforeCommitHandler[] = [];
  return {
    subscribe(handler) {
      handlers.push(handler);
    },

    async deliver(tx, events) {
      for (const handler of [...handlers, ...moduleHandlers()]) {
        await handler(tx, events);
      }
    },
  };
}
