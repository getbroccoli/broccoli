/** Where an asset stands; only handing it out makes it Reserved, from a later day, or Assigned. */
export const ASSET_STATUSES = [
  "IN_STOCK",
  "RESERVED",
  "ASSIGNED",
  "IN_REPAIR",
  "LOST",
  "RETIRED",
] as const;

export type AssetStatus = (typeof ASSET_STATUSES)[number];

/** How worn an asset is. */
export const ASSET_CONDITIONS = ["NEW", "GOOD", "WORN", "DAMAGED"] as const;

export type AssetCondition = (typeof ASSET_CONDITIONS)[number];

/** How a holding ended: the asset came back, or it was lost while held. */
export const HOLDING_OUTCOMES = ["RETURNED", "LOST"] as const;

/**
 * Why an asset may not go from `from` to `to`, or null when it may: an asset in stock goes to
 * repair, lost or retired, and from those back to stock.
 */
export function statusChangeRefusal(from: AssetStatus, to: AssetStatus): string | null {
  if (to === "ASSIGNED") return "An asset becomes Assigned when it is handed out.";
  if (to === "RESERVED") return "An asset becomes Reserved when it is handed out from a later day.";
  if (from === "RESERVED") {
    return "This asset is reserved: cancel the reservation before you change its status.";
  }
  if (from === "ASSIGNED") {
    return "This asset is assigned: take it back before you change its status.";
  }
  if (from === to) return "The asset already has this status.";
  if (from !== "IN_STOCK" && to !== "IN_STOCK") return "Put the asset back in stock first.";
  return null;
}
