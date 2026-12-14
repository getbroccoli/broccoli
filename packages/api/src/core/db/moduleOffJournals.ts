import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/** A module that is off keeps its applied journal while the start leaves it out. */
export async function anyModuleOff(db: NodePgDatabase): Promise<boolean> {
  const { rows } = await db.execute<{ found: boolean }>(
    sql`select pg_catalog.to_regclass('public.module_off') is not null as found`,
  );
  if (!rows[0]?.found) return false;
  const off = await db.execute<{ found: boolean }>(
    sql`select exists (select 1 from public.module_off) as found`,
  );
  return off.rows[0]?.found === true;
}
