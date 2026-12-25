import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { assetRepository, type Holding, holdingRepository } from "../db";

/**
 * The holding an email is about, with its asset's tag and title as they are when the email is sent;
 * none for a malformed or gone id.
 */
export async function readHolding(
  orm: Orm,
  recordId: string,
): Promise<(Holding & { tag: string }) | undefined> {
  const id = parseUuid(recordId);
  const holding = id && (await holdingRepository(orm).findByIds([id]))[0];
  if (!holding) return undefined;
  // A holding cannot outlive its asset, so a missing row is a broken read, not another asset.
  const asset = (await assetRepository(orm).findByIds([holding.assetId]))[0];
  return asset && { ...holding, title: asset.title, tag: asset.tag };
}
