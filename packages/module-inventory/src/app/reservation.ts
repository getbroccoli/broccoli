import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Asset } from "../db";
import { requireEvery } from "./access";
import { lockedAsset } from "./assetActions";
import type { HandOver, HoldingActionDependencies } from "./handOut";
import { fieldRefusal, requireHandOut, shortDay } from "./holdingRules";
import { namesOf } from "./namesOf";
import { ASSET } from "./names";
import { changeAssets } from "./changeAssets";

/** Keeps the asset for the person until `from`, when the daily job hands it over. */
export async function reserve(
  { records, employees, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  { assetId, holder, from, conditionOut, ...given }: HandOver & { assetId: string; from: string },
): Promise<void> {
  // Nobody holds it yet, so it is out of reach of a caller limited to some people.
  await requireEvery(ctx, ASSET, "update");
  const asset = await lockedAsset(ctx, tx, assetId);
  await requireFree(employees, ctx, asset, holder);
  const names = await namesOf(employees, ctx, [holder], []);
  const name = names.get(holder);
  if (!name) throw new ApplicationError("NOT_FOUND", "There is no such person.");
  const returnBy = given.returnBy ?? reservedReturnBy(asset, holder);
  requireHandOut({ from, returnBy });
  await changeAssets(records, ctx, tx, [asset], names, {
    cause: "inventory.reserved",
    // A later holder may read a line that keeps the person, so only one that changes them names them.
    reason:
      asset.reservedForId === holder
        ? `Reservation changed, now from ${shortDay(from)}`
        : `Reserved for ${name} from ${shortDay(from)}`,
    next: {
      status: "RESERVED",
      reservedForId: holder,
      reservedFrom: from,
      returnBy,
      ...(conditionOut && { condition: conditionOut }),
    },
  });
  logger?.info({ assetId, from }, "Asset reserved");
}

/** Puts a reserved asset back in stock, where it was kept. */
export async function cancelReservation(
  { records, employees, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  assetId: string,
): Promise<void> {
  await requireEvery(ctx, ASSET, "update");
  const asset = await lockedAsset(ctx, tx, assetId);
  if (asset.status !== "RESERVED") {
    throw new ApplicationError("CONFLICT", "This asset isn't reserved.");
  }
  const names = await namesOf(employees, ctx, asset.reservedForId ? [asset.reservedForId] : [], []);
  await changeAssets(records, ctx, tx, [asset], names, {
    cause: "inventory.reservation_cancelled",
    reason: `Reservation for ${reservedName(asset, names)} cancelled`,
    next: BACK_IN_STOCK,
  });
  logger?.info({ assetId }, "Asset reservation cancelled");
}

/** What a reservation that ends without a hand-over leaves on the asset. */
export const BACK_IN_STOCK = {
  status: "IN_STOCK",
  reservedForId: null,
  reservedFrom: null,
  returnBy: null,
} as const;

/**
 * Refuses to give `holder` an asset that is neither in stock nor reserved for them. The page
 * checked the status before the asset was locked; another call may have changed it since.
 */
export async function requireFree(
  employees: Employees,
  ctx: SecurityContext,
  asset: Asset,
  holder: string,
): Promise<void> {
  if (asset.status === "IN_STOCK") return;
  if (asset.status !== "RESERVED") {
    throw new ApplicationError("CONFLICT", "This asset isn't in stock.");
  }
  const { reservedForId, reservedFrom } = asset;
  if (!reservedForId || !reservedFrom || reservedForId === holder) return;
  const name = reservedName(asset, await namesOf(employees, ctx, [reservedForId], []));
  throw fieldRefusal(
    "holder",
    `Reserved for ${name} from ${shortDay(reservedFrom)}. Cancel the reservation first.`,
  );
}

/** The Return by an empty one keeps: the reservation's, when it is this person's. */
export function reservedReturnBy(asset: Asset, holder: string): string | null {
  return asset.reservedForId === holder ? asset.returnBy : null;
}

function reservedName(asset: Asset, names: ReadonlyMap<string, string>): string {
  if (!asset.reservedForId) return "a removed person";
  return names.get(asset.reservedForId) ?? "someone";
}
