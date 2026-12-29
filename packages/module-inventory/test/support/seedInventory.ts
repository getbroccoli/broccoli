import { eq, type Orm } from "@getbroccoli/sdk/db";

import { inventoryAssets, inventoryHoldings } from "../../src/db";

/** Hands the asset to `employeeId` from `from`, as the hand-out flow will: assigned, with a holding. */
export async function handOut(
  orm: Orm,
  assetId: string,
  employeeId: string,
  { from = "2026-12-01", returnBy = null }: { from?: string; returnBy?: string | null } = {},
): Promise<void> {
  await orm
    .update(inventoryAssets)
    .set({
      status: "ASSIGNED",
      holderId: employeeId,
      holderSince: from,
      returnBy,
      locationId: null,
    })
    .where(eq(inventoryAssets.id, assetId));
  await orm
    .insert(inventoryHoldings)
    .values({ assetId, employeeId, title: `From ${from}`, from, returnBy, conditionOut: "GOOD" });
}
