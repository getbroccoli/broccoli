import type { TriggerEvent } from "./eventTrigger";
import type { AskedByRule } from "./processDefinition";

/** The text with `{firstName}` and the trigger event's `{event.<field>}` filled in. */
export function filled(
  text: string,
  subject: { firstName: string } | null,
  event: TriggerEvent | null,
): string {
  return text
    .replaceAll("{firstName}", subject?.firstName ?? "them")
    .replaceAll(/\{event\.(\w+)\}/g, (_placeholder, field: string) => {
      const value = payloadOf(event)[field];
      return typeof value === "string" ? spokenDay(value) : "";
    });
}

/** The employee the trigger event names as having asked, when the step says so. */
export function askerOf(
  rule: AskedByRule | null | undefined,
  event: TriggerEvent | null,
): string | null {
  if (!rule) return null;
  const value = payloadOf(event)[rule.field];
  return typeof value === "string" ? value : null;
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;
const SPOKEN_DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A calendar day as people read it, "4 Jan 2027"; any other value as it is. */
function spokenDay(value: string): string {
  const day = CALENDAR_DAY.test(value) ? new Date(value) : null;
  return day && !Number.isNaN(day.getTime()) ? SPOKEN_DAY.format(day) : value;
}

function payloadOf(event: TriggerEvent | null): Record<string, unknown> {
  return (event?.payload ?? {}) as Record<string, unknown>;
}
