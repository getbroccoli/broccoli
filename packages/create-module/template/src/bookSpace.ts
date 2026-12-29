import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isUniqueViolation, ormOf } from "@getbroccoli/sdk/db";
import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { bookingTitle, parkingBookings } from "./parkingBookings";
import { requireRight } from "./parkingRights";
import { PARKING_SPACE, PARKING_SPACE_TYPE, spacesByIds } from "./parkingRecordType";

const BOOK_SPACE_PARAMS = z.strictObject({ spaceId: z.uuid() });

type BookSpaceParams = z.infer<typeof BOOK_SPACE_PARAMS>;

/** The space page's "Book for today": books the space for the person who pressed it, once a day. */
export function bookSpace(records: Records, logger?: Logger) {
  return {
    "acme.parking.bookSpace": {
      params: BOOK_SPACE_PARAMS,
      run: async (ctx, tx, { spaceId }) => {
        await requireRight(ctx, PARKING_SPACE, "read", "You can't book parking spaces.");
        const booker = ctx.user?.employeeId;
        if (!booker) throw new ApplicationError("FORBIDDEN", "Only employees book parking spaces.");
        const [space] = await spacesByIds(tx, [spaceId]);
        if (!space) throw new ApplicationError("NOT_FOUND", "There is no such parking space.");
        const day = todayInUtc();
        try {
          const [booking] = await ormOf(tx)
            .insert(parkingBookings)
            .values({ label: bookingTitle(space.label, day), spaceId, bookerId: booker, day })
            .returning({ id: parkingBookings.id });
          await records.trusted(tx).appendHistory(ctx, {
            recordType: PARKING_SPACE_TYPE,
            operation: "UPDATED",
            cause: { kind: "EDITED_DIRECTLY" },
            records: [
              {
                recordId: space.id,
                changes: [{ field: "booking", oldValue: null, newValue: day }],
              },
            ],
          });
          logger?.info({ spaceId, bookingId: booking!.id }, "Parking space booked");
        } catch (error) {
          if (!isUniqueViolation(error, "parking_bookings_space_day_unique")) throw error;
          throw new ApplicationError(
            "CONFLICT",
            `Space “${space.label}” is already booked for today.`,
          );
        }
        return { message: `Space “${space.label}” booked for today` };
      },
    } satisfies PageActionRegistration<BookSpaceParams>,
  };
}
