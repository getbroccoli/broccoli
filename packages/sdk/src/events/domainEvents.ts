/**
 * Every event a module can publish, by type. Publishers add their events by
 * declaration merging, so no central list has to be edited.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging.
export interface DomainEvents {}

export type EventType = keyof DomainEvents;

export type DomainEvent = {
  [Type in EventType]: { type: Type; payload: DomainEvents[Type] };
}[EventType];

/** An event with the id it got when it was published, which stays with it wherever it goes. */
// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents -- `never` here only until modules add their events.
export type PublishedEvent = DomainEvent & { id: string };

/** What a module does when an event happens, by event type. */
export type EventHandlers = {
  [Type in EventType]?: (payload: DomainEvents[Type]) => Promise<void>;
};
