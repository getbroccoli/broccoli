import type { Db } from "pg-boss";
import { z } from "zod";

const blockers = z.strictObject({ largeObjects: z.boolean(), eventTriggers: z.boolean() });

/** Large objects make a restore script commit early, and an event trigger would run inside it. */
export async function recoveryBlockers(db: Pick<Db, "executeSql">) {
  const { rows } = await db.executeSql(`
    select exists (select 1 from pg_catalog.pg_largeobject_metadata) as "largeObjects",
      exists (select 1 from pg_catalog.pg_event_trigger) as "eventTriggers"`);
  return blockers.parse(rows[0]);
}
