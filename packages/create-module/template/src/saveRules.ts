import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";
import { eq, ormOf } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";

import { requireRight } from "./parkingRights";
import { PARKING_RULES } from "./parkingRulesRecordType";
import { parkingRules } from "./parkingRules";

const SAVE_RULES_PARAMS = z.strictObject({ rulesId: z.uuid(), askToConfirm: z.boolean() });

type SaveRulesParams = z.infer<typeof SAVE_RULES_PARAMS>;

/** The rules page's Save: sets how the module behaves, for admins. */
export function saveRules(logger?: Logger) {
  return {
    "acme.parking.saveRules": {
      params: SAVE_RULES_PARAMS,
      run: async (ctx, tx, { rulesId, askToConfirm }) => {
        await requireRight(ctx, PARKING_RULES, "update", "Only admins can change the rules.");
        await ctx.requireWrite(PARKING_RULES, ["public"], ["askToConfirm"]);
        await ormOf(tx)
          .update(parkingRules)
          .set({ askToConfirm })
          .where(eq(parkingRules.id, rulesId));
        logger?.info({ askToConfirm }, "Parking rules saved");
      },
    } satisfies PageActionRegistration<SaveRulesParams>,
  };
}
