import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { recordPropertyReach } from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { readableRecordValue } from "./recordValue";

/**
 * Which of these ids of one record type the caller may read: by the type's own rule, else by their
 * subjects, or, for a record that is gone, only with a read reaching every record. An unregistered
 * type reads as none.
 */
export async function readableAmong(
  ctx: SecurityContext,
  registration: RecordTypeRegistration | undefined,
  ids: readonly string[],
): Promise<(id: string) => boolean> {
  if (!registration) return () => false;
  const canonical = ids.filter((id) => registration.canonicalId(id) === id);
  if ("readableIds" in registration) {
    const readable = await registration.readableIds(ctx, canonical);
    return (id) => readable.has(id);
  }
  const { object } = registration.permissions;
  const { property } = registration;
  if (property) {
    if (canonical.length === 0) return () => false;
    const valid = new Set(canonical);
    const reach = await recordPropertyReach(ctx, property, object, "read");
    if (reach.unnamedScope === "all" && reach.values.every(({ scope }) => scope === "all")) {
      return (id) => valid.has(id);
    }
    if (
      !property.sharing &&
      reach.unnamedScope === "none" &&
      reach.values.every(({ scope }) => scope === "none")
    ) {
      return () => false;
    }
    const rows = await property.readRecords(canonical);
    return (id) => valid.has(id) && readableRecordValue(reach, rows.get(id));
  }
  const scope = await ctx.recordScope(object, "read");
  // Every record, gone ones too: no subject to read.
  if (scope === "all") return () => true;
  const subjects = await registration.subjectsOf(canonical);
  return (id) => {
    const subject = subjects.get(id);
    return subject !== undefined && isInRecordScope(scope, subject);
  };
}
