import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import { eq, ormOf } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { TriggeringEventRegistration } from "@getbroccoli/sdk/processes";
import type { Records } from "@getbroccoli/sdk/records";

import { requireRight } from "./parkingRights";
import { PARKING_SPACE, PARKING_SPACE_TYPE, spacesByIds } from "./parkingRecordType";
import { parkingRules, RULES_ID } from "./parkingRules";
import { parkingSpaces } from "./parkingSpaces";
import { appendSpaceHistory } from "./spaceActions";

const ASSIGN_SPACE_PARAMS = z.strictObject({ spaceId: z.uuid(), holder: z.uuid().nullable() });

type AssignSpaceParams = z.infer<typeof ASSIGN_SPACE_PARAMS>;

/** The space page's save: gives the space a holder, or none, as the person who changed it, and asks the new holder to confirm when the rules say so. */
export function assignSpace(employees: Employees, records: Records) {
  return {
    "acme.parking.assignSpace": {
      params: ASSIGN_SPACE_PARAMS,
      run: async (ctx, tx, { spaceId, holder }) => {
        await requireRight(ctx, PARKING_SPACE, "update", "You can't change parking spaces.");
        const [space] = await spacesByIds(tx, [spaceId]);
        if (!space) throw new ApplicationError("NOT_FOUND", "There is no such parking space.");
        if (space.holderId === holder) return;
        await ctx.requireWrite(PARKING_SPACE, ["public"], ["holder"]);
        if (holder && !(await employees.read(ctx, [holder])).has(holder)) {
          throw new ApplicationError("INVALID_INPUT", "There is no such person.");
        }
        await ormOf(tx)
          .update(parkingSpaces)
          .set({ holderId: holder, assignedById: ctx.user?.employeeId ?? null })
          .where(eq(parkingSpaces.id, space.id));
        await appendSpaceHistory(records, ctx, tx, space.id, [
          { field: "holder", oldValue: space.holderId, newValue: holder },
        ]);
        // Starts the confirm-space process once the change commits, when the rules ask for it.
        const [rules] = await ormOf(tx)
          .select()
          .from(parkingRules)
          .where(eq(parkingRules.id, RULES_ID));
        if (holder && rules?.askToConfirm) {
          tx.publish("acme.parking.space_assigned", { spaceId: space.id });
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
