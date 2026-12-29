import { ApplicationError } from "@getbroccoli/sdk";
import type { Connection, Orm } from "@getbroccoli/sdk/db";
import {
  type HistoryLine,
  recordPropertyReach,
  type RecordType,
  type RecordTypeRegistration,
  type RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext, Subject } from "@getbroccoli/sdk/security";

import { findHistoryValues } from "../db";
import { readableAmong, readableRecordValue, registrationOf } from "../domain";
import { createRecordHistoryService, type HistoryPageArgs } from "./recordHistoryService";

export const historyRefusal = () =>
  new ApplicationError("FORBIDDEN", "You cannot read this history.");

/** One page of a record's history, once the caller was found to read the record. */
export type ReadPage = (
  ctx: SecurityContext,
  record: {
    recordType: RecordType;
    registration: RecordTypeRegistration;
    recordId: string;
    subject?: Subject;
  },
  args: HistoryPageArgs,
) => Promise<Connection<HistoryLine>>;

export function createReadPage(orm: Orm, registry: RecordTypeRegistry): ReadPage {
  const history = createRecordHistoryService();
  return async (ctx, { recordType, registration, recordId, subject }, args) => {
    const subjects = subject === undefined ? undefined : new Map([[recordId, subject]]);
    const [filter, only, omitted] = await Promise.all([
      withHiddenIgnored(ctx, registration, recordId, args, subjects),
      readableLines(ctx, orm, registry, recordType, [recordId]),
      omittedFields(ctx, registration, [recordId], subjects),
    ]);
    const page = await history.read(orm, recordType, recordId, { ...filter, only, omitted });
    await requireStillReadable(ctx, registration, recordId);
    return page;
  };
}

/**
 * Limits the records' lines to those about a record the caller may read, for a type whose
 * registration leaves the others out; undefined, no limit, for any other type.
 */
export async function readableLines(
  ctx: SecurityContext,
  orm: Orm,
  registry: RecordTypeRegistry,
  recordType: RecordType,
  recordIds: readonly string[],
): Promise<HistoryPageArgs["only"]> {
  const { references = {}, omitsLinesAbout } = registrationOf(registry, recordType) ?? {};
  if (!omitsLinesAbout) return undefined;
  const fields = Object.keys(references).filter((field) => references[field] === omitsLinesAbout);
  const ids = await findHistoryValues(orm, { recordType, recordIds, fields });
  const isReadable = await readableAmong(ctx, registrationOf(registry, omitsLinesAbout), ids);
  return { fields, values: ids.filter(isReadable) };
}

/** The fields whose changes the records' lines leave out for this caller, by record id; records with none are left out. */
export async function omittedFields(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  recordIds: readonly string[],
  subjects?: ReadonlyMap<string, Subject>,
): Promise<Map<string, string[]>> {
  const { omitsHiddenChangesOf } = registration;
  if (!omitsHiddenChangesOf || !registration.hiddenFields) return new Map();
  const hidden = await registration.hiddenFields(ctx, recordIds, subjects);
  return new Map(
    [...hidden].flatMap(([recordId, fields]) => {
      const omitted = omitsHiddenChangesOf.filter((field) => fields.has(field));
      return omitted.length > 0 ? [[recordId, omitted] as const] : [];
    }),
  );
}

export async function ownHistory(
  ctx: SecurityContext,
  readPage: ReadPage,
  recordType: RecordType,
  registration: Extract<RecordTypeRegistration, { readableIds: unknown }>,
  canonicalId: string | null,
  args: HistoryPageArgs,
): Promise<Connection<HistoryLine>> {
  const readable = canonicalId && (await registration.readableIds(ctx, [canonicalId]));
  if (!readable || !readable.has(canonicalId)) throw historyRefusal();
  return readPage(ctx, { recordType, registration, recordId: canonicalId }, args);
}

export async function propertyHistory(
  ctx: SecurityContext,
  readPage: ReadPage,
  recordType: RecordType,
  registration: Extract<RecordTypeRegistration, { permissions: unknown }>,
  canonicalId: string | null,
  args: HistoryPageArgs,
): Promise<Connection<HistoryLine>> {
  const { property } = registration;
  if (!property || canonicalId === null) throw historyRefusal();
  const [reach, rows] = await Promise.all([
    recordPropertyReach(ctx, property, registration.permissions.object, "read"),
    property.readRecords([canonicalId]),
  ]);
  const row = rows.get(canonicalId);
  if (!readableRecordValue(reach, row)) throw historyRefusal();
  const subject = row?.subject ?? undefined;
  return readPage(ctx, { recordType, registration, recordId: canonicalId, subject }, args);
}

/**
 * Refuses a reader who lost access to the record while its history was read, such as a driver
 * whose job was reassigned meanwhile, so no history shows a change made after their access ended.
 */
async function requireStillReadable(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  recordId: string,
): Promise<void> {
  if (!(await readableAmong(ctx, registration, [recordId]))(recordId)) throw historyRefusal();
}

/** The page arguments with a filter ignoring the fields the caller may not read on the record; no filter, none. */
async function withHiddenIgnored(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  recordId: string,
  args: HistoryPageArgs,
  subjects?: ReadonlyMap<string, Subject>,
): Promise<HistoryPageArgs> {
  if (!args.changingAnyOf && !args.changingNoneOf) return args;
  const hidden = await registration.hiddenFields?.(ctx, [recordId], subjects);
  return { ...args, ignoring: [...(hidden?.get(recordId) ?? [])] };
}
