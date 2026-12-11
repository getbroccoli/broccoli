import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { user } from "../../auth";

/** A user who made a change, as history and attachments name them. */
export interface Author {
  email: string;
  name: string;
}

/** The current email and name of each of these users that still exists, by user id. */
export async function findAuthors(
  db: Orm | Tx,
  userIds: readonly string[],
): Promise<Map<string, Author>> {
  const rows = await ormOf(db)
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(anyOf(user.id, userIds));
  return new Map(rows.map(({ id, ...author }) => [id, author]));
}
