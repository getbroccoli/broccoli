import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { isUniqueViolation, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, holdingRepository, ONE_OPEN_HOLDING_INDEX } from "../db";
import type { AssetCondition } from "../domain";
import { requireEvery } from "./access";
import { lockedAsset } from "./assetActions";
import { HANDED_OUT_EMAIL, notifyHolder } from "./holdingEmails";
import { fieldRefusal, requireHandOut, shortDay } from "./holdingRules";
import { namesOf } from "./namesOf";
import { ASSET } from "./names";
import { changeAssets } from "./changeAssets";

/** What handing out and taking back use: without `notifications`, nobody is emailed. */
export interface HoldingActionDependencies {
  records: Records;
  employees: Employees;
  notifications?: Notifications;
  logger?: Logger;
}

/** Whom assets go to, since when, until when for a loan, and in what condition. */
export type HandOver = {
  holder: string;
  from?: string | null;
  returnBy?: string | null;
  conditionOut: AssetCondition;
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
  // The page checked the status before this lock; another call may have changed it since.
  if (asset.status !== "IN_STOCK")
    throw new ApplicationError("CONFLICT", "This asset isn't in stock.");
  await handOutAssets(dependencies, ctx, tx, [asset], handOver);
}

/** Hands these locked stock assets, which the caller may manage, to one person, who gets one email. */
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
  const holderName = names.get(holder);
  if (!holderName) throw new ApplicationError("NOT_FOUND", "There is no such person.");
  requireHandOut(ctx, { holder, from, returnBy });
  const since = from ?? todayInLondon();
  await requireAfterLastHolder(tx, assets, since);
  const holdings = await openingHoldings(() =>
    holdingRepository(tx).insert(
      assets.map((asset) => ({
        assetId: asset.id,
        employeeId: holder,
        title: asset.title,
        from: since,
        returnBy: returnBy ?? null,
        conditionOut,
        handedOutById: ctx.user?.employeeId ?? null,
      })),
    ),
  );
  await changeAssets(records, ctx, tx, assets, names, {
    cause: "inventory.handed_out",
    reason: `Handed out to ${holderName}`,
    next: {
      status: "ASSIGNED",
      holderId: holder,
      holderSince: since,
      returnBy: returnBy ?? null,
      condition: conditionOut,
      locationId: null,
    },
  });
  for (const { assetId, id } of holdings) {
    logger?.info({ assetId, holdingId: id }, "Asset handed out");
  }
  await notifyHolder({ notifications, logger }, ctx, tx, holdings, HANDED_OUT_EMAIL);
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
