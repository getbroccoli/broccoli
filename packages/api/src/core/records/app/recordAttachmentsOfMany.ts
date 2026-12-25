import type { RecordAttachment, RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { recordAttachmentRepository } from "../db";
import {
  attachmentsVisibleTo,
  type AttachmentLookup,
  enabledRegistration,
} from "./recordAttachmentRights";

type ReadLookup = Pick<AttachmentLookup, "orm" | "registry" | "reader">;

/** Each requested record's readable attachments, by canonical id, in one query for all of them. */
export async function listMany(
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
  { orm, registry, reader }: ReadLookup,
): Promise<Map<string, RecordAttachment[]>> {
  const registration = enabledRegistration(registry, recordType);
  if (!registration) return new Map();
  const canonical = [...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? []))];
  const [readable, records] = await Promise.all([
    reader.filterReadable(ctx, recordType, canonical),
    registration.loadRecords(canonical),
  ]);
  const visible = canonical.filter((id) => readable.includes(id) && records.has(id));
  const [stored, isVisible] = await Promise.all([
    recordAttachmentRepository(orm).findByRecords(recordType, visible),
    attachmentsVisibleTo(ctx, registration, visible),
  ]);
  const byRecord = new Map(visible.map((id) => [id, [] as RecordAttachment[]]));
  for (const attachment of stored.filter(isVisible))
    byRecord.get(attachment.recordId)?.push(attachment);
  return byRecord;
}

/** Matches first, then one rights check for both sides, so an unreadable match leaves no trace. */
export async function findSameFiles(
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
  { orm, registry, reader }: ReadLookup,
): Promise<Map<string, string[]>> {
  const registration = enabledRegistration(registry, recordType);
  if (!registration) return new Map();
  const canonical = [...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? []))];
  const pairs = await recordAttachmentRepository(orm).findSameFiles(recordType, canonical);
  const ids = [...new Set(pairs.flatMap(({ file, other }) => [file.recordId, other.recordId]))];
  const readable = await reader.filterReadable(ctx, recordType, ids);
  const isVisible = await attachmentsVisibleTo(ctx, registration, readable);
  const readableIds = new Set(readable);
  const matches = new Map<string, Set<string>>();
  for (const { file, other } of pairs) {
    if (![file, other].every((side) => readableIds.has(side.recordId) && isVisible(side))) continue;
    matches.set(file.recordId, (matches.get(file.recordId) ?? new Set()).add(other.recordId));
  }
  return new Map([...matches].map(([id, others]) => [id, [...others]]));
}
