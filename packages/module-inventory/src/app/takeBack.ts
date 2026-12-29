import { ApplicationError } from "@getbroccoli/sdk";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, type Holding, holdingRepository } from "../db";
import type { AssetCondition } from "../domain";
import { lockedAsset } from "./assetActions";
import { conditionWord } from "./assetFields";
import type { HoldingActionDependencies } from "./handOut";
import { notifyHolder, TAKEN_BACK_EMAIL } from "./holdingEmails";
import { fieldRefusal, isCaller, requireNotLater, shortDay } from "./holdingRules";
import { namesOf } from "./namesOf";
import { changeAssets, keptAtKnownLocation } from "./changeAssets";

/** How a holding ends: back in stock in a condition, perhaps at a location, or lost. */
export type Ending = { until?: string | null } & (
  | { outcome: "RETURNED"; conditionIn: AssetCondition; location?: string | null }
  | { outcome: "LOST" }
);

export async function takeBack(
  dependencies: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  { assetId, ...ending }: Ending & { assetId: string },
): Promise<void> {
  const asset = await lockedAsset(ctx, tx, assetId);
  if (asset.status !== "ASSIGNED") {
    throw new ApplicationError("CONFLICT", "This asset isn't handed out.");
  }
  if (asset.holderId && isCaller(ctx, asset.holderId)) {
    throw new ApplicationError("CONFLICT", "You can't take an asset back from yourself.");
  }
  await takeBackAssets(dependencies, ctx, tx, [asset], ending);
}

/**
 * Takes back these locked assigned assets, which the caller may manage and doesn't hold; each
 * person who held some gets one email.
 */
export async function takeBackAssets(
  { records, employees, notifications, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  assets: readonly Asset[],
  ending: Ending,
): Promise<void> {
  const holdings = await holdingRepository(tx).findOpen(assets.map(({ id }) => id));
  const until = ending.until ?? todayInLondon();
  requireNotLater(until, "until");
  requireNotBeforeFrom(assets, holdings, until);
  const returned = ending.outcome === "RETURNED" ? ending : null;
  const location = returned?.location ?? null;
  const byHolder = groupedByHolder(assets, holdings);
  const people = [...byHolder.keys()].filter((id) => id !== null);
  const names = await namesOf(employees, ctx, people, [location]);
  await keptAtKnownLocation(async () => {
    await holdingRepository(tx).close(
      holdings.map(({ id }) => id),
      {
        until,
        outcome: ending.outcome,
        conditionIn: returned?.conditionIn ?? null,
        locationId: location,
        takenBackById: ctx.user?.employeeId ?? null,
      },
    );
    for (const [holder, held] of byHolder) {
      await changeAssets(records, ctx, tx, held, names, {
        cause: returned ? "inventory.taken_back" : "inventory.marked_lost",
        reason: takeBackReason(holder, returned, names),
        next: {
          status: returned ? "IN_STOCK" : "LOST",
          holderId: null,
          holderSince: null,
          returnBy: null,
          ...(returned && { condition: returned.conditionIn }),
          locationId: location,
        },
      });
    }
  });
  for (const { id } of assets) {
    const holdingId = holdings.find(({ assetId }) => assetId === id)?.id;
    logger?.info({ assetId: id, holdingId, outcome: ending.outcome }, "Asset taken back");
  }
  for (const theirs of Map.groupBy(holdings, ({ employeeId }) => employeeId).values()) {
    await notifyHolder({ notifications, logger }, ctx, tx, theirs, TAKEN_BACK_EMAIL);
  }
}

/** These assets by who holds them; removing a person deletes their holdings, so their assets come under null. */
function groupedByHolder(assets: readonly Asset[], holdings: readonly Holding[]) {
  return Map.groupBy(
    assets,
    ({ id }) => holdings.find(({ assetId }) => assetId === id)?.employeeId ?? null,
  );
}

/** The history line's reason; `holder` is null when that person was removed, `returned` when the asset was lost. */
function takeBackReason(
  holder: string | null,
  returned: Extract<Ending, { outcome: "RETURNED" }> | null,
  names: ReadonlyMap<string, string>,
): string {
  const holderName = holder ? (names.get(holder) ?? "someone") : "a removed person";
  if (!returned) return `Marked lost while with ${holderName}`;
  const keptAt = returned.location
    ? `, kept at ${names.get(returned.location) ?? "a location"}`
    : "";
  return `Taken back from ${holderName}, ${conditionWord(returned.conditionIn)}${keptAt}`;
}

/** Refuses an Until before one of these holdings began, naming its asset among several. */
function requireNotBeforeFrom(
  assets: readonly Asset[],
  holdings: readonly Holding[],
  until: string,
): void {
  const latest = holdings.toSorted((a, b) => b.from.localeCompare(a.from))[0];
  if (!latest || until >= latest.from) return;
  const tag = assets.find(({ id }) => id === latest.assetId)!.tag;
  const why = assets.length === 1 ? "" : `, when ${tag} was handed out`;
  throw fieldRefusal("until", `Until can't be before ${shortDay(latest.from)}${why}.`);
}
