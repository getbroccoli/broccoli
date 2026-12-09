import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { parseDateField } from "@getbroccoli/sdk/employees";

import type { DayPart } from "../domain";
import type { BookingInput } from "./bookTimeOffService";

const NOTE_MAX_LENGTH = 1_000;

/** A booking's input once its ids and dates are checked. */
export interface ParsedBooking {
  employeeId: string;
  timeOffTypeId: string;
  startDate: CalendarDate;
  endDate: CalendarDate;
  halfDays: ReadonlyMap<CalendarDate, DayPart>;
  note: string | null;
  /** Saving refuses a total cost other than this one; null when nobody was shown one. */
  expectedDays: number | null;
}

/** Refuses ids, dates, a note or half days that are not what a booking takes. */
export function parseBooking(input: BookingInput): ParsedBooking {
  const employeeId = parseUuid(input.employeeId);
  const timeOffTypeId = parseUuid(input.timeOffTypeId);
  if (!employeeId) {
    throw new ApplicationError("NOT_FOUND", "No employee has this id.");
  }
  if (!timeOffTypeId) {
    throw new ApplicationError("NOT_FOUND", "No time off type has this id.");
  }
  const startDate = parseDateField("startDate", input.startDate);
  const endDate = parseDateField("endDate", input.endDate);
  if (endDate < startDate) {
    throw invalidInput([{ field: "endDate", code: "before_start" }]);
  }
  const note = input.note?.trim() || null;
  if (note && note.length > NOTE_MAX_LENGTH) {
    throw invalidInput([{ field: "note", code: "too_long" }]);
  }
  const halfDays = new Map(
    (input.halfDays ?? []).map(
      ({ date, dayPart }) => [parseDateField("halfDays", date), dayPart] as const,
    ),
  );
  const expectedDays = input.expectedDays ?? null;
  return { employeeId, timeOffTypeId, startDate, endDate, halfDays, note, expectedDays };
}
