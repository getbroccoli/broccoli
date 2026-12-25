import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { assetRepository, type Holding, holdingRepository } from "../db";

/**
 * The holdings an email is about: this one, then the person's others opened or closed in the same
 * change. Each has its asset's tag and title as they are when the email is sent; none for a
 * malformed or gone id.
 */
export async function readHoldings(
  orm: Orm,
  recordId: string,
  moment: "opened" | "closed",
): Promise<(Holding & { tag: string })[]> {
  const id = parseUuid(recordId);
  const holding = id && (await holdingRepository(orm).findByIds([id]))[0];
  if (!holding) return [];
  const holdings = await holdingRepository(orm).batchOf(holding, moment);
  const assets = await assetRepository(orm).findByIds(holdings.map(({ assetId }) => assetId));
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return holdings.flatMap((each) => {
    const asset = byId.get(each.assetId);
    return asset ? [{ ...each, title: asset.title, tag: asset.tag }] : [];
  });
}
