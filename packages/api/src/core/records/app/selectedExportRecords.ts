import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordExportRegistration, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { recordExportRepository } from "../db";
import {
  EXPORT_MAX_ROWS,
  ExportTooManyRowsError,
  readableAmong,
  type RecordListInput,
} from "../domain";
import { readListedRecords } from "./readListedRecords";
import { readablePort } from "./recordPortService";
import { type RecordExportSources, registeredType } from "./usableRecordExportFormats";

/** What one export is made from: a format, its answers and the records. */
export interface RecordExportSelection {
  /** The format's registered name, such as `expenses.sage_50`. */
  format: string;
  /** The answers to what the format asks, by name. */
  inputsJson?: unknown;
  /** The records by id, in the file's order; without them the list's conditions pick them. */
  recordIds?: readonly string[] | null;
  filter?: RecordListInput["filter"];
  search?: RecordListInput["search"];
  order?: RecordListInput["order"];
  /** Whether records an earlier export in this format held go in again. */
  includeExported?: boolean | null;
  /** Records to leave out, such as those a problem names. */
  leaveOutRecordIds?: readonly string[] | null;
}

/** The records the export holds, after the ones left out, and how many went out before. */
export async function selectedRecords(
  ctx: SecurityContext,
  { formats, registry, orm }: RecordExportSources & { orm: Orm },
  selection: RecordExportSelection,
): Promise<{ recordIds: string[]; exportedCount: number }> {
  const format = formats[selection.format]!;
  const leftOut = new Set(selection.leaveOutRecordIds ?? []);
  const asked = (await askedRecords(ctx, registry, format, selection)).filter(
    (id) => !leftOut.has(id),
  );
  if (format.plain) return { recordIds: asked, exportedCount: 0 };
  const exported = await recordExportRepository(orm).findExported(selection.format, asked);
  return {
    recordIds: selection.includeExported ? asked : asked.filter((id) => !exported.has(id)),
    exportedCount: exported.size,
  };
}

/** The records asked for by id or by the list's conditions; refuses ids the caller cannot read. */
async function askedRecords(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  format: RecordExportRegistration,
  { recordIds, filter, search, order }: RecordExportSelection,
): Promise<string[]> {
  if (!recordIds) {
    const registration = registeredType(registry, format.recordType);
    const port = await readablePort(ctx, format.recordType, registration);
    const listed = await readListedRecords(ctx, registry, port, { filter, search, order });
    return listed.map(({ id }) => id);
  }
  const unique = [...new Set(recordIds)];
  if (unique.length > EXPORT_MAX_ROWS) throw new ExportTooManyRowsError();
  const readable = await readableRecordIds(ctx, registry, format, unique);
  if (readable.length < unique.length) {
    throw new ApplicationError(
      "NOT_FOUND",
      "Some of these records are gone, or you can’t read them any more. Reload the list and try again.",
    );
  }
  return readable;
}

/** The records among these that still exist and the caller may read, in their order. */
export async function readableRecordIds(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  { recordType }: RecordExportRegistration,
  recordIds: readonly string[],
): Promise<string[]> {
  const registration = registeredType(registry, recordType);
  const canonical = recordIds.filter((id) => registration.canonicalId(id) === id);
  const [existing, isReadable] = await Promise.all([
    registration.loadRecords(canonical),
    readableAmong(ctx, registration, canonical),
  ]);
  return canonical.filter((id) => existing.has(id) && isReadable(id));
}
