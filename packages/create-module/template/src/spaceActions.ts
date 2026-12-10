import { z } from "zod";
import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import { eq, isUniqueViolation, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { FieldChange, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { requireRight } from "./parkingRights";
import { PARKING_SPACE, PARKING_SPACE_TYPE } from "./parkingRecordType";
import { parkingSpaces } from "./parkingSpaces";

const SPACE_LABEL_INDEX = "parking_spaces_label_unique";

const label = z.string().trim().min(1).max(40);

const ADD_SPACE_PARAMS = z.strictObject({ label });

const UPDATE_SPACE_PARAMS = z
  .strictObject({
    spaceId: z.uuid(),
    label: label.optional(),
    description: z.string().max(4000).nullable().optional(),
  })
  .refine(({ label, description }) => label !== undefined || description !== undefined, {
    message: "Give a label or a description.",
  });

type AddSpaceParams = z.infer<typeof ADD_SPACE_PARAMS>;
type UpdateSpaceParams = z.infer<typeof UPDATE_SPACE_PARAMS>;

/** The space pages' actions that add a space and change its label or description, each as the person who pressed the button. */
export function spaceActions(records: Records, logger?: Logger) {
  return {
    "acme.parking.addSpace": {
      params: ADD_SPACE_PARAMS,
      run: async (ctx, tx, { label }) => {
        await requireRight(ctx, PARKING_SPACE, "create", "Only admins can add parking spaces.");
        const [space] = await savingLabel(label, () =>
          ormOf(tx).insert(parkingSpaces).values({ label }).returning({ id: parkingSpaces.id }),
        );
        logger?.info({ spaceId: space!.id }, "Parking space added");
        return { label };
      },
    } satisfies PageActionRegistration<AddSpaceParams>,
    "acme.parking.updateSpace": {
      params: UPDATE_SPACE_PARAMS,
      run: async (ctx, tx, params: UpdateSpaceParams) => {
        await requireRight(ctx, PARKING_SPACE, "update", "You can't change parking spaces.");
        const [space] = await lockSpace(tx, params.spaceId);
        if (!space) throw new ApplicationError("NOT_FOUND", "There is no such parking space.");
        const next = {
          label: params.label ?? space.label,
          description:
            params.description === undefined
              ? space.description
              : params.description?.trim() || null,
        };
        const changes = (["label", "description"] as const).flatMap((field) =>
          next[field] === space[field]
            ? []
            : [{ field, oldValue: space[field], newValue: next[field] }],
        );
        if (changes.length > 0) {
          await ctx.requireWrite(
            PARKING_SPACE,
            ["public"],
            changes.map(({ field }) => field),
          );
          // Only the changed fields, so a save of one cannot undo another's.
          const set = Object.fromEntries(changes.map(({ field, newValue }) => [field, newValue]));
          await savingLabel(next.label, () =>
            ormOf(tx).update(parkingSpaces).set(set).where(eq(parkingSpaces.id, space.id)),
          );
          await appendSpaceHistory(records, ctx, tx, space.id, changes);
          logger?.info({ spaceId: space.id }, "Parking space changed");
        }
        return { label: next.label };
      },
    } satisfies PageActionRegistration<UpdateSpaceParams>,
  };
}

/** Reads the space with the given id and holds it until the transaction ends, so saves of it queue. */
async function lockSpace(tx: Tx, id: string) {
  return ormOf(tx).select().from(parkingSpaces).where(eq(parkingSpaces.id, id)).for("update");
}

/** Adds one line to the space's history. */
export async function appendSpaceHistory(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  spaceId: string,
  changes: FieldChange[],
): Promise<void> {
  await records.trusted(tx).appendHistory(ctx, {
    recordType: PARKING_SPACE_TYPE,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: spaceId, changes }],
  });
}

/** Runs a write that sets a space's label, and tells the person when another space has it. */
async function savingLabel<Saved>(label: string, write: () => Promise<Saved>): Promise<Saved> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, SPACE_LABEL_INDEX)) {
      throw invalidInput([
        { field: "label", code: "taken", message: `Another space is called “${label}”.` },
      ]);
    }
    throw error;
  }
}
