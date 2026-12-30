import { z } from "zod";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";

import { ASSET_CONDITIONS } from "../domain";
import { handOut, type HoldingActionDependencies } from "./handOut";
import { ASSET_RECORD_TYPE } from "./names";
import { cancelReservation, reserve } from "./reservation";
import { takeBack } from "./takeBack";

const DAY = z.iso.date();
/** Stored ids are lowercase, so a history label is found by the id as given. */
const ID = z.uuid().toLowerCase();
const CONDITION = z
  .enum(ASSET_CONDITIONS)
  .nullish()
  .describe("Empty when nobody checked: the asset keeps the condition on record.");

/** What a hand out states besides the assets. */
export const HAND_OVER = {
  holder: ID,
  from: DAY.nullish(),
  returnBy: DAY.nullish(),
  conditionOut: CONDITION,
};
const HAND_OUT_PARAMS = z.strictObject({
  assetId: z.uuid(),
  ...HAND_OVER,
  from: HAND_OVER.from.describe(
    "The day it becomes theirs; empty is today. A later day reserves the asset for them: nobody else can be given it, and it is handed over and they are emailed on that day.",
  ),
  returnBy: HAND_OVER.returnBy.describe(
    "The day a loan ends. Empty keeps the day already reserved for this person; cancel the reservation first to clear it.",
  ),
});
type HandOutParams = z.infer<typeof HAND_OUT_PARAMS>;

/** What a return states besides the assets. */
export const RETURN = { until: DAY.nullish(), conditionIn: CONDITION, location: ID.nullish() };
const TAKE_BACK_PARAMS = z.discriminatedUnion("outcome", [
  z.strictObject({ assetId: z.uuid(), outcome: z.literal("RETURNED"), ...RETURN }),
  z.strictObject({ assetId: z.uuid(), outcome: z.literal("LOST"), until: DAY.nullish() }),
]);
type TakeBackParams = z.infer<typeof TAKE_BACK_PARAMS>;

const CANCEL_RESERVATION_PARAMS = z.strictObject({ assetId: z.uuid() });

/** Handing an asset to a person, now or from a later day, and taking it back, each run as the person who pressed the button. */
export function holdingActions(dependencies: HoldingActionDependencies) {
  return {
    "inventory.handOut": {
      params: HAND_OUT_PARAMS,
      shownWhen: {
        recordType: ASSET_RECORD_TYPE,
        field: "status",
        values: ["IN_STOCK", "RESERVED"],
        recordIdParam: "assetId",
      },
      run: (ctx, tx, params) => {
        // The dialog says an empty From means today; only an import may pair it with a past Return by.
        const from = params.from ?? todayInLondon();
        const give = from > todayInLondon() ? reserve : handOut;
        return give(dependencies, ctx, tx, { ...params, from });
      },
    } satisfies PageActionRegistration<HandOutParams>,
    "inventory.cancelReservation": {
      params: CANCEL_RESERVATION_PARAMS,
      shownWhen: {
        recordType: ASSET_RECORD_TYPE,
        field: "status",
        values: ["RESERVED"],
        recordIdParam: "assetId",
      },
      run: (ctx, tx, { assetId }) => cancelReservation(dependencies, ctx, tx, assetId),
    } satisfies PageActionRegistration<z.infer<typeof CANCEL_RESERVATION_PARAMS>>,
    "inventory.takeBack": {
      params: TAKE_BACK_PARAMS,
      shownWhen: {
        recordType: ASSET_RECORD_TYPE,
        field: "status",
        values: ["ASSIGNED"],
        recordIdParam: "assetId",
      },
      // Taking it back can put the asset out of the caller's reach, so its page can't show the change.
      run: async (ctx, tx, params) => {
        await takeBack(dependencies, ctx, tx, params);
        return { message: params.outcome === "LOST" ? "Asset marked lost." : "Asset taken back." };
      },
    } satisfies PageActionRegistration<TakeBackParams>,
  };
}
