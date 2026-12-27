import type { EventProcessTrigger, TriggeringEventRegistration } from "@getbroccoli/sdk/processes";

import { type EventTrigger, FROM_EVENT, type ProcessDefinition } from "./processDefinition";
import { listClauseHolds } from "./valueClauses";

export type { TriggeringEventRegistration };

/** The events that may start a process, by type. */
export type TriggeringEvents = Readonly<Record<string, TriggeringEventRegistration>>;

/** An event as a trigger reads it. */
export interface TriggerEvent {
  id: string;
  type: string;
  payload: unknown;
}

/** One run to start: a process, the event that triggered it and one record the event is about. */
export interface EventStart<Event extends TriggerEvent = TriggerEvent> {
  processId: string;
  event: Event;
  recordType: string;
  recordId: string;
}

/**
 * The runs the events start, one per matching process and record, in the order of the events,
 * then the processes, then the event's records.
 */
export function matchEventStarts<Event extends TriggerEvent>(
  processes: readonly { processId: string; trigger: ProcessDefinition["trigger"] }[],
  events: readonly Event[],
  triggeringEvents: TriggeringEvents,
): EventStart<Event>[] {
  return matchStarts(processes, events, triggeringEvents, false);
}

/**
 * As `matchEventStarts`, for processes modules declare: a filter on a list field, such as an
 * update's changed fields, matches when any of its items is listed.
 */
export function matchDeclaredEventStarts<Event extends TriggerEvent>(
  processes: readonly {
    processId: string;
    trigger: ProcessDefinition["trigger"] | EventProcessTrigger;
  }[],
  events: readonly Event[],
  triggeringEvents: TriggeringEvents,
): EventStart<Event>[] {
  return matchStarts(processes, events, triggeringEvents, true);
}

function matchStarts<Event extends TriggerEvent>(
  processes: readonly {
    processId: string;
    trigger: ProcessDefinition["trigger"] | EventProcessTrigger;
  }[],
  events: readonly Event[],
  triggeringEvents: TriggeringEvents,
  listsMatchAnyItem: boolean,
): EventStart<Event>[] {
  return events.flatMap((event) =>
    processes.flatMap(({ processId, trigger }) =>
      trigger.kind === "on_event" && isTriggeredBy(trigger, event, listsMatchAnyItem)
        ? startsOf(processId, event, triggeringEvents[event.type])
        : [],
    ),
  );
}

/** The event as it concerns one of its records, as that record's run keeps it. */
export function eventAboutRecord(
  { id, type, payload }: TriggerEvent,
  recordId: string,
  triggeringEvents: TriggeringEvents,
): TriggerEvent {
  return { id, type, payload: triggeringEvents[type]!.payloadFor(payload, recordId) };
}

function isTriggeredBy(
  trigger: Pick<EventTrigger, "event" | "when">,
  { type, payload }: TriggerEvent,
  listsMatchAnyItem: boolean,
): boolean {
  return type === trigger.event && doesPayloadMatch(trigger, payload, listsMatchAnyItem);
}

/** Whether every condition of the trigger holds for this event's payload. */
export function doesPayloadMatch(
  trigger: Pick<EventTrigger, "when">,
  payload: unknown,
  listsMatchAnyItem = false,
): boolean {
  if (!trigger.when) return true;
  return [trigger.when].flat().every((clause) => {
    const value = (payload as Record<string, unknown>)[clause.field] ?? null;
    return listClauseHolds(clause, listsMatchAnyItem && Array.isArray(value) ? value : [value]);
  });
}

function startsOf<Event extends TriggerEvent>(
  processId: string,
  event: Event,
  registration: TriggeringEventRegistration | undefined,
): EventStart<Event>[] {
  if (!registration) return [];
  const recordType =
    registration.recordType === FROM_EVENT
      ? ((event.payload as Record<string, string>)[registration.recordTypeField!] as string)
      : registration.recordType;
  return registration
    .recordIds(event.payload)
    .map((recordId) => ({ processId, event, recordType, recordId }));
}
