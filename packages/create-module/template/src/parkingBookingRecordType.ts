import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  type RecordTypeRegistration,
  recordStorage,
  storedRecordType,
} from "@getbroccoli/sdk/records";

import { parkingBookings } from "./parkingBookings";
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

/** How screens list a space's bookings. A booking's rights are its space's. */
export function parkingBookingRecordType(orm: Orm): RecordTypeRegistration {
  return storedRecordType(orm, {
    storage: PARKING_BOOKING_STORAGE,
    permissions: { object: PARKING_SPACE, editableFields: [] },
    port: {
      label: "Booking",
      labelPlural: "Bookings",
      title: "label",
      fields: PARKING_BOOKING_FIELDS,
    },
  });
}
