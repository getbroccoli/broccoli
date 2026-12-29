import { isForeignKeyViolation, type Tx } from "@getbroccoli/sdk/db";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, type AssetHolding, assetRepository } from "../db";
import { fieldRefusal } from "./holdingRules";
import { ASSET_RECORD_TYPE } from "./names";

/** The history causes reserving, handing out and taking back write, with the label each shows. */
export const HOLDING_HISTORY_CAUSES = {
  "inventory.reserved": "Reserved",
  "inventory.reservation_cancelled": "Reservation cancelled",
  "inventory.handed_out": "Handed out",
  "inventory.taken_back": "Taken back",
  "inventory.marked_lost": "Marked lost",
} as const;

/** The asset's port field each holding column shows as, for its history line. */
const ASSET_HOLDING_FIELDS: Record<keyof AssetHolding, string> = {
  status: "status",
  holderId: "holder",
  holderSince: "holderSince",
  returnBy: "returnBy",
  reservedForId: "reservedFor",
  reservedFrom: "reservedFrom",
  condition: "condition",
  locationId: "location",
};

const LOCATION_FOREIGN_KEYS = [
  "inventory_holdings_location_id_locations_id_fk",
  "inventory_assets_location_id_locations_id_fk",
];

/** Writes the assets' new fields and one history line each with those that changed, naming people and places by `names`. */
export async function changeAssets(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  assets: readonly Asset[],
  names: ReadonlyMap<string, string>,
  {
    cause,
    reason,
    next,
  }: {
    cause: keyof typeof HOLDING_HISTORY_CAUSES | "EDITED_DIRECTLY";
    reason?: string;
    next: Partial<AssetHolding>;
  },
): Promise<void> {
  await assetRepository(tx).setHolding(
    assets.map(({ id }) => id),
    next,
  );
  await records.trusted(tx).appendHistory(ctx, {
    recordType: ASSET_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: cause },
    reason,
    records: assets.map((asset) => ({
      recordId: asset.id,
      changes: changesOf(asset, next, names),
    })),
  });
}

/** Runs `write`, answering a location that is gone as a refusal of the field. */
export async function keptAtKnownLocation(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (!LOCATION_FOREIGN_KEYS.some((key) => isForeignKeyViolation(error, key))) throw error;
    throw fieldRefusal("location", "Choose a location from the list.");
  }
}

function changesOf(asset: Asset, next: Partial<AssetHolding>, names: ReadonlyMap<string, string>) {
  const labelled = (key: "oldLabel" | "newLabel", value: string | null) => {
    const name = value && names.get(value);
    return name ? { [key]: name } : {};
  };
  return (Object.keys(next) as (keyof AssetHolding)[]).flatMap((column) => {
    const oldValue = asset[column];
    const newValue = next[column] ?? null;
    if (oldValue === newValue) return [];
    return {
      field: ASSET_HOLDING_FIELDS[column],
      oldValue,
      newValue,
      ...labelled("oldLabel", oldValue),
      ...labelled("newLabel", newValue),
    };
  });
}
