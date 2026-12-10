import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import { eq, ormOf } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { TriggeringEventRegistration } from "@getbroccoli/sdk/processes";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import { PARKING_SPACE, PARKING_SPACE_TYPE, spacesByIds } from "./parkingRecordType";
import { parkingSpaces } from "./parkingSpaces";

const ASSIGN_SPACE_PARAMS = z.strictObject({ spaceId: z.uuid(), holder: z.uuid().nullable() });

type AssignSpaceParams = z.infer<typeof ASSIGN_SPACE_PARAMS>;

/** The space page's save: gives the space a holder, or none, as the person who changed it. */
export function assignSpace(employees: Employees) {
  return {
    "acme.parking.assignSpace": {
      params: ASSIGN_SPACE_PARAMS,
      run: async (ctx, tx, { spaceId, holder }) => {
        // First, so a person who may not change spaces learns nothing of the space.
        if (!isInRecordScope(await ctx.recordScope(PARKING_SPACE, "update"), "public")) {
          throw new ApplicationError("FORBIDDEN", "You can't change parking spaces.");
        }
        const [space] = await spacesByIds(tx, [spaceId]);
        if (!space) throw new ApplicationError("NOT_FOUND", "There is no such parking space.");
        if (space.holderId === holder) return;
        if (holder && !(await employees.read(ctx, [holder])).has(holder)) {
          throw new ApplicationError("INVALID_INPUT", "There is no such person.");
        }
        await ormOf(tx)
          .update(parkingSpaces)
          .set({ holderId: holder, assignedById: ctx.user?.employeeId ?? null })
          .where(eq(parkingSpaces.id, space.id));
        // Starts the confirm-space process once the change commits.
        if (holder) {
          tx.publish("acme.parking.space_assigned", {
            spaceId: space.id,
            byEmployeeId: ctx.user?.employeeId ?? null,
          });
        }
      },
    } satisfies PageActionRegistration<AssignSpaceParams>,
  };
}

/** Connects a space's new holder to the space, so the process runs about it. */
export const spaceAssigned: TriggeringEventRegistration = {
  recordType: PARKING_SPACE_TYPE,
  recordIds: (payload) => [z.object({ spaceId: z.string() }).parse(payload).spaceId],
  payloadFor: (payload) => payload,
};
