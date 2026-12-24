import { ApplicationError } from "@getbroccoli/sdk";
import { isUniqueViolation, type Tx } from "@getbroccoli/sdk/db";

import { ASSET_TAG_INDEX, assetRepository } from "../db";
import { numberedTag } from "../domain";

/** The next numbered tag no asset holds, counted in `tx`, so a rolled-back add takes no number. */
export async function nextFreeTag(tx: Tx): Promise<string> {
  const assets = assetRepository(tx);
  for (;;) {
    const tag = numberedTag(await assets.nextTagNumber());
    if ((await assets.takenTags([tag])).size === 0) return tag;
  }
}

export function takenTag(tag: string): ApplicationError {
  return new ApplicationError("CONFLICT", `Tag ${tag} is taken.`, [
    { field: "tag", code: "taken" },
  ]);
}

/** Runs a write that sets `tag`, refusing a tag another asset holds. */
export async function savingTag<Result>(
  tag: string,
  write: () => Promise<Result>,
): Promise<Result> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, ASSET_TAG_INDEX)) {
      throw takenTag(tag);
    }
    throw error;
  }
}
