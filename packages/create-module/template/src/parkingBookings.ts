import { date, pgTable, sql, text, timestamp, unique, uuid } from "@getbroccoli/sdk/db";
import type { CalendarDate } from "@getbroccoli/sdk/dates";

import { parkingSpaces } from "./parkingSpaces";

/** A booking's title: the space's label and the day, which the list shows as its name. */
export function bookingTitle(spaceLabel: string, day: CalendarDate): string {
  return `${spaceLabel} · ${day}`;
}

/** A space's bookings, one per day, which the unique constraint enforces. */
export const parkingBookings = pgTable(
  "parking_bookings",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    /** The booking's title, written by whoever books the space. */
    label: text("label").notNull(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => parkingSpaces.id, { onDelete: "cascade" }),
    bookerId: uuid("booker_id").notNull(),
    day: date("day", { mode: "string" }).$type<CalendarDate>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("parking_bookings_space_day_unique").on(table.spaceId, table.day)],
);

/** A booking's row. */
export type Booking = typeof parkingBookings.$inferSelect;
