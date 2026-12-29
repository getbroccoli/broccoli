import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { FieldDescription, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { portSourceOf, readPortRows } from "./recordPortService";

/**
 * The titles of the records these link field values name, by `<record type>:<value>`, one checked
 * read per type. A record the caller may not read has none; any other failed read throws. With
 * `tx` it also finds a record that transaction added.
 */
export async function readLinkTitles(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  values: readonly (readonly [field: FieldDescription, value: unknown])[],
  tx?: Tx,
): Promise<Map<string, string>> {
  const wanted = new Map<string, Set<string>>();
  for (const [{ kind, to }, value] of values) {
    if (kind !== "link" || !to || typeof value !== "string") continue;
    wanted.set(to, (wanted.get(to) ?? new Set()).add(value));
  }
  const titles = new Map<string, string>();
  for (const [to, ids] of wanted) {
    const source = portSourceOf(registry, to as RecordType);
    if (!source) continue;
    const rows = await readPortRows(ctx, source, [...ids], [], tx).catch(noneWhenForbidden);
    const titleOf = new Map(rows.map(({ id, title }) => [id, title]));
    for (const id of ids) {
      const title = titleOf.get(source.registration.canonicalId(id) ?? "");
      if (title !== undefined) titles.set(`${to}:${id}`, title);
    }
  }
  return titles;
}

function noneWhenForbidden(error: unknown): [] {
  if (error instanceof ApplicationError && error.code === "FORBIDDEN") return [];
  throw error;
}
