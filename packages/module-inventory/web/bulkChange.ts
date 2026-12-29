import {
  type AssetStatus,
  type BulkChange,
  CHANGED_FIELDS,
  leftOutReason,
  type LeftOutReason,
} from "../src/domain";
import type { BulkChangeQuery } from "./__generated__/graphql";

type AssetRow = Pick<BulkChangeQuery["recordsByIds"][number], "id" | "title" | "valuesJson"> & {
  access: { editableFields: string[] };
};

export interface LeftOutAsset {
  id: string;
  title: string;
  reason: LeftOutReason;
}

/** What `change` would do to these assets, by the same rules the action applies again. */
export function previewOf(
  change: BulkChange,
  rows: readonly AssetRow[],
  viewer: { employeeId: string | undefined; location: string | null | undefined },
): { changing: { id: string; title: string }[]; leftOut: LeftOutAsset[] } {
  const changing: { id: string; title: string }[] = [];
  const leftOut: LeftOutAsset[] = [];
  for (const { id, title, valuesJson, access } of rows) {
    const { status, holder, location } = valuesJson as {
      status: AssetStatus;
      holder: string | null;
      location: string | null;
    };
    const reason = leftOutReason(change, {
      status,
      manageable: CHANGED_FIELDS[change].every((field) => access.editableFields.includes(field)),
      heldByCaller: holder !== null && holder === viewer.employeeId,
      alreadyThere: viewer.location === location,
    });
    if (reason) leftOut.push({ id, title, reason });
    else changing.push({ id, title });
  }
  return { changing, leftOut };
}
