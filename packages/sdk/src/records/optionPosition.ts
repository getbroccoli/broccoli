import type { SQL } from "drizzle-orm";

import { sql } from "../db";

/**
 * A choice's sort value: the place of the stored option id in the options as given, so reordering a
 * field in Settings reorders the records; an option that carries its own `position` sorts by it,
 * and one without by where it shows.
 */
export function optionPosition(
  options: readonly { id: string; position?: number }[],
  value: SQL,
): SQL {
  const positions = Object.fromEntries(
    options.map(({ id, position }, index) => [id, position ?? index]),
  );
  return sql`((${JSON.stringify(positions)}::jsonb ->> (${value}))::float8)`;
}
