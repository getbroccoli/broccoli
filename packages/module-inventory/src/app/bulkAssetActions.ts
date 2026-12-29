import { z } from "zod";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";

import { ASSET_IDS, bulkResult, sortAssets } from "./bulkAssets";
import { handOutAssets, type HoldingActionDependencies } from "./handOut";
import { HAND_OVER, RETURN } from "./holdingActions";
import { requireNotLater } from "./holdingRules";
import { namesOf } from "./namesOf";
import { changeAssets, keptAtKnownLocation } from "./changeAssets";
import { takeBackAssets } from "./takeBack";

const HAND_OUT_ASSETS_PARAMS = z.strictObject({ assetIds: ASSET_IDS, ...HAND_OVER });
const TAKE_BACK_ASSETS_PARAMS = z.strictObject({ assetIds: ASSET_IDS, ...RETURN });
const SET_ASSETS_LOCATION_PARAMS = z.strictObject({
  assetIds: ASSET_IDS,
  location: RETURN.location,
});

/**
 * The single actions on up to 100 assets at once. Each changes the assets it can and answers how
 * many it changed and left out, with a message that says why.
 */
export function bulkAssetActions(dependencies: HoldingActionDependencies) {
  const { records, employees, logger } = dependencies;
  return {
    "inventory.handOutAssets": {
      params: HAND_OUT_ASSETS_PARAMS,
      run: async (ctx, tx, { assetIds, ...handOver }) => {
        // Only one asset at a time can be reserved from a later day.
        if (handOver.from) requireNotLater(handOver.from, "from");
        const { changing, leftOut } = await sortAssets(ctx, tx, assetIds, "handOut");
        if (changing.length > 0) {
          const from = handOver.from ?? todayInLondon();
          await handOutAssets(dependencies, ctx, tx, changing, { ...handOver, from });
        }
        return bulkResult("handed out", changing.length, leftOut);
      },
    } satisfies PageActionRegistration<z.infer<typeof HAND_OUT_ASSETS_PARAMS>>,
    "inventory.takeBackAssets": {
      params: TAKE_BACK_ASSETS_PARAMS,
      run: async (ctx, tx, { assetIds, ...ending }) => {
        const { changing, leftOut } = await sortAssets(ctx, tx, assetIds, "takeBack");
        if (changing.length > 0) {
          await takeBackAssets(dependencies, ctx, tx, changing, { outcome: "RETURNED", ...ending });
        }
        return bulkResult("taken back", changing.length, leftOut);
      },
    } satisfies PageActionRegistration<z.infer<typeof TAKE_BACK_ASSETS_PARAMS>>,
    "inventory.setAssetsLocation": {
      params: SET_ASSETS_LOCATION_PARAMS,
      run: async (ctx, tx, { assetIds, location }) => {
        const locationId = location ?? null;
        const { changing, leftOut } = await sortAssets(
          ctx,
          tx,
          assetIds,
          "setLocation",
          locationId,
        );
        if (changing.length > 0) {
          const places = [locationId, ...changing.map((asset) => asset.locationId)];
          const names = await namesOf(employees, ctx, [], places);
          await keptAtKnownLocation(() =>
            changeAssets(records, ctx, tx, changing, names, {
              cause: "EDITED_DIRECTLY",
              next: { locationId },
            }),
          );
        }
        for (const { id } of changing) logger?.info({ assetId: id }, "Asset location set");
        return bulkResult("moved", changing.length, leftOut);
      },
    } satisfies PageActionRegistration<z.infer<typeof SET_ASSETS_LOCATION_PARAMS>>,
  };
}
