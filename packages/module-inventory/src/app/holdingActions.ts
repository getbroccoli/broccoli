import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { formatShortDay, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import { isForeignKeyViolation, isUniqueViolation, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Notifications, PageNotice } from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type Asset,
  type AssetHolding,
  assetRepository,
  holdingRepository,
  ONE_OPEN_HOLDING_INDEX,
} from "../db";
import { ASSET_CONDITIONS } from "../domain";
import { conditionWord } from "./assetFields";
import { lockedAsset } from "./assetActions";
import { namesOf } from "./namesOf";
import { ASSET_RECORD_TYPE, HOLDING_RECORD_TYPE } from "./names";

const DAY = z.iso.date();
/** Stored ids are lowercase, so a history label is found by the id as given. */
const ID = z.uuid().toLowerCase();
const CONDITION = z.enum(ASSET_CONDITIONS);

const HAND_OUT_PARAMS = z.strictObject({
  assetId: z.uuid(),
  holder: ID,
  from: DAY.nullish(),
  returnBy: DAY.nullish(),
  conditionOut: CONDITION,
});
type HandOutParams = z.infer<typeof HAND_OUT_PARAMS>;

const TAKE_BACK_PARAMS = z.discriminatedUnion("outcome", [
  z.strictObject({
    assetId: z.uuid(),
    outcome: z.literal("RETURNED"),
    until: DAY.nullish(),
    conditionIn: CONDITION,
    location: ID,
  }),
  z.strictObject({ assetId: z.uuid(), outcome: z.literal("LOST"), until: DAY.nullish() }),
]);
type TakeBackParams = z.infer<typeof TAKE_BACK_PARAMS>;

const LOCATION_FOREIGN_KEYS = [
  "inventory_holdings_location_id_locations_id_fk",
  "inventory_assets_location_id_locations_id_fk",
];

/** The asset's port field each holding column shows as, for its history line. */
const ASSET_HOLDING_FIELDS: Record<keyof AssetHolding, string> = {
  status: "status",
  holderId: "holder",
  holderSince: "holderSince",
  returnBy: "returnBy",
  condition: "condition",
  locationId: "location",
};

export const HANDED_OUT_EMAIL = "inventory.asset_handed_out";
export const TAKEN_BACK_EMAIL = "inventory.asset_taken_back";

/** The history causes hand out and take back write, with the label each shows. */
export const HOLDING_HISTORY_CAUSES = {
  "inventory.handed_out": "Handed out",
  "inventory.taken_back": "Taken back",
  "inventory.marked_lost": "Marked lost",
} as const;

/** What handing out and taking back use: without `notifications`, nobody is emailed. */
export interface HoldingActionDependencies {
  records: Records;
  employees: Employees;
  notifications?: Notifications;
  logger?: Logger;
}

/** Handing an asset to a person and taking it back, each run as the person who pressed the button. */
export function holdingActions(dependencies: HoldingActionDependencies) {
  return {
    "inventory.handOut": {
      params: HAND_OUT_PARAMS,
      shownWhen: {
        recordType: ASSET_RECORD_TYPE,
        field: "status",
        values: ["IN_STOCK"],
        recordIdParam: "assetId",
      },
      run: (ctx, tx, params) => handOut(dependencies, ctx, tx, params),
    } satisfies PageActionRegistration<HandOutParams>,
    "inventory.takeBack": {
      params: TAKE_BACK_PARAMS,
      shownWhen: {
        recordType: ASSET_RECORD_TYPE,
        field: "status",
        values: ["ASSIGNED"],
        recordIdParam: "assetId",
      },
      run: (ctx, tx, params) => takeBack(dependencies, ctx, tx, params),
    } satisfies PageActionRegistration<TakeBackParams>,
  };
}

export async function handOut(
  { records, employees, notifications, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  { assetId, holder, from, returnBy, conditionOut }: HandOutParams,
): Promise<void> {
  const asset = await lockedAsset(ctx, tx, assetId);
  // The page checked the status before this lock; another call may have changed it since.
  if (asset.status !== "IN_STOCK")
    throw new ApplicationError("CONFLICT", "This asset isn't in stock.");
  const callerId = ctx.user?.employeeId ?? null;
  const names = await namesOf(employees, ctx, [holder], [asset.locationId]);
  const holderName = names.get(holder);
  if (!holderName) throw new ApplicationError("NOT_FOUND", "There is no such person.");
  requireHandOut(ctx, { holder, from, returnBy });
  const since = from ?? todayInLondon();
  await requireAfterLastHolder(tx, assetId, since);
  const holding = await openingHolding(() =>
    holdingRepository(tx).insert({
      assetId,
      employeeId: holder,
      title: asset.title,
      from: since,
      returnBy: returnBy ?? null,
      conditionOut,
      handedOutById: callerId,
    }),
  );
  await setHolding(records, ctx, tx, asset, names, {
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
  logger?.info({ assetId, holdingId: holding.id }, "Asset handed out");
  await notifyHolder(notifications, logger, ctx, tx, assetId, {
    recipient: { kind: "employee", employeeId: holder },
    emailTemplateKey: HANDED_OUT_EMAIL,
    record: { recordType: HOLDING_RECORD_TYPE, recordId: holding.id },
    key: `inventory.handOut:${holding.id}`,
  });
}

async function takeBack(
  { records, employees, notifications, logger }: HoldingActionDependencies,
  ctx: SecurityContext,
  tx: Tx,
  params: TakeBackParams,
): Promise<void> {
  const asset = await lockedAsset(ctx, tx, params.assetId);
  const holding = await holdingRepository(tx).findOpen(asset.id);
  // Removing a person deletes their holdings, which leaves their asset assigned with none to close.
  if (!holding && asset.status !== "ASSIGNED") {
    throw new ApplicationError("CONFLICT", "This asset isn't handed out.");
  }
  if (holding && isCaller(ctx, holding.employeeId)) {
    throw new ApplicationError("CONFLICT", "You can't take an asset back from yourself.");
  }
  const until = params.until ?? todayInLondon();
  requireNotLater(until, "until");
  if (holding && until < holding.from) {
    throw fieldRefusal("until", `Until can't be before ${shortDay(holding.from)}.`);
  }
  const returned = params.outcome === "RETURNED" ? params : null;
  const names = await namesOf(employees, ctx, holding ? [holding.employeeId] : [], [
    returned?.location ?? null,
  ]);
  const holderName = holding ? (names.get(holding.employeeId) ?? "someone") : "a removed person";
  await keptAtKnownLocation(async () => {
    if (holding) {
      await holdingRepository(tx).close(holding.id, {
        until,
        outcome: params.outcome,
        conditionIn: returned?.conditionIn ?? null,
        locationId: returned?.location ?? null,
        takenBackById: ctx.user?.employeeId ?? null,
      });
    }
    await setHolding(records, ctx, tx, asset, names, {
      cause: returned ? "inventory.taken_back" : "inventory.marked_lost",
      reason: returned
        ? `Taken back from ${holderName}, ${conditionWord(returned.conditionIn)}, kept at ${names.get(returned.location) ?? "a location"}`
        : `Marked lost while with ${holderName}`,
      next: {
        status: returned ? "IN_STOCK" : "LOST",
        holderId: null,
        holderSince: null,
        returnBy: null,
        condition: returned?.conditionIn ?? asset.condition,
        locationId: returned?.location ?? null,
      },
    });
  });
  logger?.info(
    { assetId: asset.id, holdingId: holding?.id, outcome: params.outcome },
    "Asset taken back",
  );
  if (!holding) return;
  await notifyHolder(notifications, logger, ctx, tx, asset.id, {
    recipient: { kind: "employee", employeeId: holding.employeeId },
    emailTemplateKey: TAKEN_BACK_EMAIL,
    record: { recordType: HOLDING_RECORD_TYPE, recordId: holding.id },
    key: `inventory.takeBack:${holding.id}`,
  });
}

/** Whether this is the caller, or whoever acts as them. */
function isCaller(ctx: SecurityContext, employeeId: string): boolean {
  return employeeId === ctx.user?.employeeId || employeeId === ctx.actor?.employeeId;
}

async function requireAfterLastHolder(tx: Tx, assetId: string, from: string): Promise<void> {
  const lastUntil = await holdingRepository(tx).lastUntil(assetId);
  if (lastUntil && from < lastUntil) {
    throw fieldRefusal(
      "from",
      `From can't be before ${shortDay(lastUntil)}, when the last holder gave it back.`,
    );
  }
}

/** Refuses the caller as holder, a From after today and a Return by before From. */
export function requireHandOut(
  ctx: SecurityContext,
  { holder, from, returnBy }: Pick<HandOutParams, "holder" | "from" | "returnBy">,
): void {
  if (isCaller(ctx, holder)) {
    throw fieldRefusal("holder", "You can't hand an asset to yourself.");
  }
  if (from) requireNotLater(from, "from");
  // Without a From, the day the loan began is unknown, as for an overdue one in an import.
  if (from && returnBy && returnBy < from) {
    throw fieldRefusal("returnBy", `Return by can't be before ${shortDay(from)}.`);
  }
}

function requireNotLater(day: string, field: "from" | "until"): void {
  if (day > todayInLondon()) {
    throw fieldRefusal(field, "Pick today or an earlier day.");
  }
}

/** A refusal the dialog shows under `field`, in its own words. */
function fieldRefusal(field: string, message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [{ field, code: "invalid", message }]);
}

function shortDay(day: string): string {
  return formatShortDay(parseCalendarDate(day)!);
}

async function openingHolding<Result>(write: () => Promise<Result>): Promise<Result> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, ONE_OPEN_HOLDING_INDEX)) {
      throw new ApplicationError("CONFLICT", "This asset is already handed out.");
    }
    throw error;
  }
}

async function keptAtKnownLocation(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (!LOCATION_FOREIGN_KEYS.some((key) => isForeignKeyViolation(error, key))) throw error;
    throw fieldRefusal("location", "Choose a location from the list.");
  }
}

/** Writes the asset's new holder fields and one history line with those that changed, naming people and places by `names`. */
async function setHolding(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  asset: Asset,
  names: ReadonlyMap<string, string>,
  {
    cause,
    reason,
    next,
  }: { cause: keyof typeof HOLDING_HISTORY_CAUSES; reason: string; next: AssetHolding },
): Promise<void> {
  await assetRepository(tx).setHolding(asset.id, next);
  const labelled = (key: "oldLabel" | "newLabel", value: string | null) => {
    const name = value && names.get(value);
    return name ? { [key]: name } : {};
  };
  const changes = (Object.keys(ASSET_HOLDING_FIELDS) as (keyof AssetHolding)[])
    .filter((column) => asset[column] !== next[column])
    .map((column) => ({
      field: ASSET_HOLDING_FIELDS[column],
      oldValue: asset[column],
      newValue: next[column],
      ...labelled("oldLabel", asset[column]),
      ...labelled("newLabel", next[column]),
    }));
  await records.trusted(tx).appendHistory(ctx, {
    recordType: ASSET_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: cause },
    reason,
    records: [{ recordId: asset.id, changes }],
  });
}

/** Emails the holder; a refusal, such as a holder who hasn't joined, leaves the change made. */
async function notifyHolder(
  notifications: Notifications | undefined,
  logger: Logger | undefined,
  ctx: SecurityContext,
  tx: Tx,
  assetId: string,
  notice: PageNotice,
): Promise<void> {
  if (!notifications) return;
  try {
    await notifications.forPageAction(ctx, tx).notify(notice);
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    logger?.info(
      { assetId, holdingId: notice.record.recordId, code: error.code },
      "Holder not emailed",
    );
  }
}
