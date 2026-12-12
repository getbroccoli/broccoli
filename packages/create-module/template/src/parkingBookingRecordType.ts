import { parseUuid } from "@getbroccoli/sdk";
import { inArray, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
  recordStorage,
} from "@getbroccoli/sdk/records";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import { type Booking, parkingBookings } from "./parkingBookings";
import { PARKING_SPACE, PARKING_SPACE_TYPE } from "./parkingRecordType";

/** The record type its pages name. */
export const PARKING_BOOKING_TYPE = "acme.parking.Booking";

const PARKING_BOOKING_FIELDS: FieldDescription[] = [
  { name: "label", label: "Booking", kind: "text" },
  { name: "space", label: "Space", kind: "link", to: PARKING_SPACE_TYPE, filterable: true },
  { name: "booker", label: "Booked by", kind: "person" },
  { name: "day", label: "Day", kind: "date", sortable: true },
];

/** Where a booking's plain fields are stored, so Broccoli lists them without the module repeating them. */
const PARKING_BOOKING_STORAGE = recordStorage({
  table: parkingBookings,
  id: parkingBookings.id,
  columns: {
    label: parkingBookings.label,
    space: parkingBookings.spaceId,
    booker: parkingBookings.bookerId,
    day: parkingBookings.day,
  },
});

/** How screens list a space's bookings; a booking's rights are its space's. */
export function parkingBookingRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map(
        (await bookingsByIds(orm, ids)).map((booking) => [booking.id, bookingRecord(booking)]),
      ),
    // A space is about nobody, so its bookings are too.
    subjectsOf: async (ids) =>
      new Map((await bookingsByIds(orm, ids)).map(({ id }) => [id, "public"])),
    // Bookings come from booking a space, never from editing a row.
    permissions: { object: PARKING_SPACE, editableFields: [] },
    port: {
      label: "Booking",
      labelPlural: "Bookings",
      title: "label",
      fields: PARKING_BOOKING_FIELDS,
      storage: PARKING_BOOKING_STORAGE,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          storage: PARKING_BOOKING_STORAGE,
          title: parkingBookings.label,
          scope: { object: PARKING_SPACE },
          fields: PARKING_BOOKING_FIELDS,
          toRecord: bookingRecord,
        }),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(PARKING_SPACE, "read"), "public")) {
          return new Map();
        }
        return new Map(
          (await bookingsByIds(orm, ids)).map((booking) => [booking.id, bookingRecord(booking)]),
        );
      },
    },
  };
}

function bookingRecord(booking: Booking): PortRecord {
  return {
    id: booking.id,
    title: booking.label,
    values: {
      label: booking.label,
      space: booking.spaceId,
      booker: booking.bookerId,
      day: booking.day,
    },
  };
}

/** The bookings of these ids; an id that is not a UUID matches none. */
async function bookingsByIds(db: Orm | Tx, ids: readonly string[]): Promise<Booking[]> {
  const canonical = ids.flatMap((id) => parseUuid(id) ?? []);
  if (canonical.length === 0) return [];
  return ormOf(db).select().from(parkingBookings).where(inArray(parkingBookings.id, canonical));
}
