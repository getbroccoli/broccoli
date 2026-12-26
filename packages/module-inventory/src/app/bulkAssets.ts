import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, assetRepository } from "../db";
import { type BulkChange, CHANGED_FIELDS, leftOutReason, type LeftOutReason } from "../domain";
import { holdersInReach } from "./access";
import { isCaller } from "./holdingRules";
import { ASSET } from "./names";

/** The assets of one bulk change: as many as a page's address lists. */
export const ASSET_IDS = z
  .array(z.uuid().toLowerCase())
  .min(1, "Choose at least one asset.")
  .max(100, "Choose 100 assets or fewer.");

const REASON_WORDS: Record<LeftOutReason, string> = {
  OUT_OF_REACH: "not yours to manage",
  HELD_BY_YOU: "held by you",
  ALREADY_THERE: "already there",
  RESERVED: "reserved",
  ASSIGNED: "assigned",
  IN_STOCK: "in stock",
  IN_REPAIR: "in repair",
  LOST: "lost",
  RETIRED: "retired",
};

/**
 * Locks these assets and sorts them into those `change` can be made to and why each other is left
 * out. Refuses a caller who may change no asset at all; an id of no asset is out of reach.
 */
export async function sortAssets(
  ctx: SecurityContext,
  tx: Tx,
  assetIds: readonly string[],
  change: BulkChange,
  location?: string | null,
): Promise<{ changing: Asset[]; leftOut: LeftOutReason[] }> {
  if ((await ctx.recordScope(ASSET, "update")) === "none") {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
  const ids = new Set(assetIds);
  const assets = await assetRepository(tx).lock([...ids]);
  const inReach = await holdersInReach(
    ctx,
    assets.map(({ holderId }) => holderId),
    CHANGED_FIELDS[change],
  );
  const changing: Asset[] = [];
  const leftOut = Array<LeftOutReason>(ids.size - assets.length).fill("OUT_OF_REACH");
  for (const asset of assets) {
    const reason = leftOutReason(change, {
      status: asset.status,
      manageable: inReach(asset.holderId),
      heldByCaller: asset.holderId !== null && isCaller(ctx, asset.holderId),
      alreadyThere: asset.locationId === (location ?? null),
    });
    if (reason) leftOut.push(reason);
    else changing.push(asset);
  }
  return { changing, leftOut };
}

/**
 * What a bulk change answers: its counts, and a message such as "2 assets handed out. 1 left out:
 * 1 retired." or "Nothing was handed out. 1 left out: 1 assigned."
 */
export function bulkResult(done: string, changed: number, leftOut: readonly LeftOutReason[]) {
  const counts = [...Map.groupBy(leftOut, (reason) => reason)].map(
    ([reason, each]) => `${each.length} ${REASON_WORDS[reason]}`,
  );
  const message =
    changed === 0
      ? `Nothing was ${done}.`
      : `${changed} ${changed === 1 ? "asset" : "assets"} ${done}.`;
  return {
    changed,
    leftOut: leftOut.length,
    message:
      counts.length === 0
        ? message
        : `${message} ${leftOut.length} left out: ${counts.join(", ")}.`,
  };
}
