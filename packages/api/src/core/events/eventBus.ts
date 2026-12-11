import type { Logger } from "@getbroccoli/sdk";
import type { DomainEvent, EventHandlers } from "@getbroccoli/sdk/events";

/**
 * Delivers events to the handlers of every module, in process, reading the module handlers once
 * per dispatch. Events are dispatched after the transaction that published them commits.
 */
export interface EventBus {
  subscribe(handlers: EventHandlers): void;
  /** Runs each subscribed handler in turn; a failing handler is logged, never thrown. */
  dispatch(events: readonly DomainEvent[]): Promise<void>;
}

export function createEventBus(
  logger: Logger,
  moduleHandlers: () => readonly EventHandlers[] = () => [],
): EventBus {
  const subscriptions: EventHandlers[] = [];

  async function deliver(
    { type, payload }: DomainEvent,
    eventHandlers: readonly EventHandlers[],
  ): Promise<void> {
    for (const handlers of eventHandlers) {
      // Narrowing by `type` does not reach a mapped handler type, hence the cast.
      const handler = handlers[type] as ((payload: unknown) => Promise<void>) | undefined;
      try {
        await handler?.(payload);
      } catch (error) {
        logger.error({ err: error, eventType: type }, "Event handler failed");
      }
    }
  }

  return {
    subscribe(handlers) {
      subscriptions.push(handlers);
    },

    async dispatch(events) {
      const handlers = [...subscriptions, ...moduleHandlers()];
      for (const event of events) {
        await deliver(event, handlers);
      }
    },
  };
}
