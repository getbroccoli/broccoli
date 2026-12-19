import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { type Holding, holdingRepository } from "../db";

/** The holding an email is about, as it is when the email is sent; none for a malformed or gone id. */
export async function readHolding(orm: Orm, recordId: string): Promise<Holding | undefined> {
  const id = parseUuid(recordId);
  return id ? (await holdingRepository(orm).findByIds([id]))[0] : undefined;
}
