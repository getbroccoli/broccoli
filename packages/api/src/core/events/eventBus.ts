import { AsyncLocalStorage } from "node:async_hooks";
import type { Logger } from "@getbroccoli/sdk";
import type { DomainEvent, EventHandlers } from "@getbroccoli/sdk/events";

/**
 * Delivers events to the handlers of every module, in process, reading the module handlers once
 * per dispatch. Events are dispatched after the transaction that published them commits.
 */
export interface EventBus {
  subscribe(handlers: EventHandlers): void;
  /** Hears each dispatch whole, after its handlers, with the browser tab that published it. */
  listen(listener: DispatchListener): void;
  /** Runs each subscribed handler in turn, then each listener; a failure is logged, never thrown. */
  dispatch(events: readonly DomainEvent[]): Promise<void>;
}

/** Hears one dispatch; `originTab` is the browser tab whose request published it, null for none. */
export type DispatchListener = (
  events: readonly DomainEvent[],
  originTab: string | null,
) => Promise<void>;

const originTabs = new AsyncLocalStorage<string>();

/** The header a browser tab names itself in, as its live stream does in its `tab` parameter. */
export const TAB_HEADER = "x-broccoli-tab";

/** The tab id a request names, or null when it names none or something no tab id looks like. */
export function tabOf(value: unknown): string | null {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null;
}

/** Runs `work` for a request from the browser tab `tab`, so the events it publishes name that tab. */
export function fromTab<T>(tab: string | null, work: () => T): T {
  return tab === null ? work() : originTabs.run(tab, work);
}

export function createEventBus(
  logger: Logger,
  moduleHandlers: () => readonly EventHandlers[] = () => [],
): EventBus {
  const subscriptions: EventHandlers[] = [];
  const listeners: DispatchListener[] = [];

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

    listen(listener) {
      listeners.push(listener);
    },

    async dispatch(events) {
      const handlers = [...subscriptions, ...moduleHandlers()];
      const originTab = originTabs.getStore() ?? null;
      // What the handlers write in turn is Broccoli's own work, which no tab published.
      await originTabs.exit(async () => {
        for (const event of events) {
          await deliver(event, handlers);
        }
      });
      for (const listener of listeners) {
        try {
          await listener(events, originTab);
        } catch (error) {
          logger.error({ err: error }, "Dispatch listener failed");
        }
      }
    },
  };
}
