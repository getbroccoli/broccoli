import type { AssetStatus } from "./assetStatus";

/** A change one person makes to several assets at once. */
export type BulkChange = "handOut" | "takeBack" | "setLocation";

/** The asset fields each change writes, which the caller must be allowed to change. */
export const CHANGED_FIELDS: Record<BulkChange, readonly string[]> = {
  handOut: ["condition"],
  takeBack: ["condition", "location"],
  setLocation: ["location"],
};

/** Why a bulk change leaves an asset out: its status, or something about the caller or the place. */
export type LeftOutReason = AssetStatus | "OUT_OF_REACH" | "HELD_BY_YOU" | "ALREADY_THERE";

/** An asset as a bulk change weighs it. */
export interface WeighedAsset {
  status: AssetStatus;
  /** Whether the caller may change it. */
  manageable: boolean;
  heldByCaller: boolean;
  /** Whether it is already kept at the location being set. */
  alreadyThere?: boolean;
}

/** Why `change` leaves this asset out, or null when it can be made: the rules of the single actions. */
export function leftOutReason(
  change: BulkChange,
  { status, manageable, heldByCaller, alreadyThere }: WeighedAsset,
): LeftOutReason | null {
  if (!manageable) return "OUT_OF_REACH";
  if (change === "handOut") return status === "IN_STOCK" ? null : status;
  if (change === "takeBack") {
    if (status !== "ASSIGNED") return status;
    return heldByCaller ? "HELD_BY_YOU" : null;
  }
  if (status === "ASSIGNED") return status;
  return alreadyThere ? "ALREADY_THERE" : null;
}
