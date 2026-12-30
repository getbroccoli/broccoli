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

/** What `change`, to the location `target` if any, would do to these assets, by the same rules the action applies again. */
export function previewOf(
  change: BulkChange,
  rows: readonly AssetRow[],
  target: string | null | undefined,
): { changing: { id: string; title: string }[]; leftOut: LeftOutAsset[] } {
  const changing: { id: string; title: string }[] = [];
  const leftOut: LeftOutAsset[] = [];
  for (const { id, title, valuesJson, access } of rows) {
    const { status, location } = valuesJson as {
      status: AssetStatus;
      location: string | null;
    };
    const reason = leftOutReason(change, {
      status,
      manageable: CHANGED_FIELDS[change].every((field) => access.editableFields.includes(field)),
      alreadyThere: target === location,
    });
    if (reason) leftOut.push({ id, title, reason });
    else changing.push({ id, title });
  }
  return { changing, leftOut };
}
