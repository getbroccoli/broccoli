import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { isUniqueViolation, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, type Holding, holdingRepository, ONE_OPEN_HOLDING_INDEX } from "../db";
import type { AssetCondition } from "../domain";
import { requireEvery } from "./access";
import { lockedAsset } from "./assetActions";
import { HANDED_OUT_EMAIL, notifyHolder } from "./holdingEmails";
import { fieldRefusal, requireHandOut, shortDay } from "./holdingRules";
import { namesOf } from "./namesOf";
import { ASSET } from "./names";
import { changeAssets } from "./changeAssets";
import { requireFree, reservedReturnBy } from "./reservation";

/** What handing out and taking back use: without `notifications`, nobody is emailed. */
export interface HoldingActionDependencies {
  records: Records;
  employees: Employees;
  notifications?: Notifications;
  logger?: Logger;
}

/** Whom assets go to, since when, until when for a loan, and in what condition when known. */
export type HandOver = {
  holder: string;
  from?: string | null;
  returnBy?: string | null;
  conditionOut?: AssetCondition | null;
};

export async function handOut(
  dependencies: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  { assetId, ...handOver }: HandOver & { assetId: string },
): Promise<void> {
  // Nobody holds a stock asset, so it is out of reach of a caller limited to some people.
  await requireEvery(ctx, ASSET, "update");
  const asset = await lockedAsset(ctx, tx, assetId);
  await requireFree(dependencies.employees, ctx, asset, handOver.holder);
  const returnBy = handOver.returnBy ?? reservedReturnBy(asset, handOver.holder);
  await handOutAssets(dependencies, ctx, tx, [asset], { ...handOver, returnBy });
}

/** Hands these locked assets, in stock or reserved for this person, which the caller may manage, to them; they get one email. */
export async function handOutAssets(
  { records, employees, notifications, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  assets: readonly Asset[],
  { holder, from, returnBy, conditionOut }: HandOver,
): Promise<void> {
  const names = await namesOf(
    employees,
    ctx,
    [holder],
    assets.map(({ locationId }) => locationId),
  );
  if (!names.has(holder)) throw new ApplicationError("NOT_FOUND", "There is no such person.");
  requireHandOut({ from, returnBy });
  const since = from ?? todayInLondon();
  await requireAfterLastHolder(tx, assets, since);
  const holdings = await assign(records, ctx, tx, assets, names, {
    holder,
    since,
    returnBy: returnBy ?? null,
    conditionOut,
  });
  for (const { assetId, id } of holdings) {
    logger?.info({ assetId, holdingId: id }, "Asset handed out");
  }
  await notifyHolder({ notifications, logger }, ctx, tx, holdings, HANDED_OUT_EMAIL);
}

/** Opens the holdings and makes the assets Assigned, as handing out and a reservation's day both do. */
export async function assign(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  assets: readonly Asset[],
  names: ReadonlyMap<string, string>,
  {
    holder,
    since,
    returnBy,
    conditionOut,
  }: {
    holder: string;
    since: string;
    returnBy: string | null;
    conditionOut?: AssetCondition | null;
  },
): Promise<Holding[]> {
  const holdings = await openingHoldings(() =>
    holdingRepository(tx).insert(
      assets.map((asset) => ({
        assetId: asset.id,
        employeeId: holder,
        title: asset.title,
        from: since,
        returnBy,
        conditionOut,
        handedOutById: ctx.user?.employeeId ?? null,
      })),
    ),
  );
  await changeAssets(records, ctx, tx, assets, names, {
    cause: "inventory.handed_out",
    reason: `Handed out to ${names.get(holder) ?? "someone"}`,
    next: {
      status: "ASSIGNED",
      holderId: holder,
      holderSince: since,
      returnBy,
      reservedForId: null,
      reservedFrom: null,
      ...(conditionOut && { condition: conditionOut }),
      locationId: null,
    },
  });
  return holdings;
}

/** Refuses a From before one of these assets was last given back, naming it among several. */
async function requireAfterLastHolder(
  tx: Tx,
  assets: readonly Asset[],
  from: string,
): Promise<void> {
  const last = await holdingRepository(tx).lastReturned(assets.map(({ id }) => id));
  if (!last || from >= last.until) return;
  const tag = assets.find(({ id }) => id === last.assetId)!.tag;
  throw fieldRefusal(
    "from",
    `From can't be before ${shortDay(last.until)}, when the last holder ${
      assets.length === 1 ? "gave it back" : `gave ${tag} back`
    }.`,
  );
}

async function openingHoldings<Result>(write: () => Promise<Result>): Promise<Result> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, ONE_OPEN_HOLDING_INDEX)) {
      throw new ApplicationError("CONFLICT", "This asset is already handed out.");
    }
    throw error;
  }
}
