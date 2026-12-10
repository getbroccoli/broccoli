import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import { addDays, type CalendarDate, todayInUtc } from "@getbroccoli/sdk/dates";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { bookingTitle, parkingBookings } from "./parkingBookings";
import { parkingSpaces } from "./parkingSpaces";

/** The demo company's spaces: the first two held by its first two people, the third free, two bookings on the first. */
export const parkingDemo = {
  fill: async (_ctx: SecurityContext, tx: Tx, people: readonly Employee[]) => {
    const [first] = await insertSpaces(tx, people);
    if (!first || !people[0] || !people[1]) return;
    const day = todayInUtc();
    await insertBooking(tx, first, people[0], day);
    await insertBooking(tx, first, people[1], addDays(day, 1));
  },
};

/** A space's demo values, with the person who may hold it. */
function insertSpaces(
  tx: Tx,
  people: readonly Employee[],
): Promise<{ id: string; label: string }[]> {
  return ormOf(tx)
    .insert(parkingSpaces)
    .values([
      { label: "A1", holderId: people[0]?.id },
      { label: "A2", holderId: people[1]?.id },
      { label: "B1" },
    ])
    .returning({ id: parkingSpaces.id, label: parkingSpaces.label });
}

async function insertBooking(
  tx: Tx,
  space: { id: string; label: string },
  booker: Employee,
  day: CalendarDate,
) {
  await ormOf(tx)
    .insert(parkingBookings)
    .values({ label: bookingTitle(space.label, day), spaceId: space.id, bookerId: booker.id, day });
}
