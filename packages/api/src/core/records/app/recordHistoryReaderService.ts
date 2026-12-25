import { ApplicationError } from "@getbroccoli/sdk";
import type { Connection, Orm, PageArgs } from "@getbroccoli/sdk/db";

import { type SecurityContext, type Subject } from "@getbroccoli/sdk/security";
import {
  type FieldChange,
  type HistoryAuthor,
  type HistoryLine,
  recordPropertyReach,
  type RecordType,
  type RecordTypeRegistration,
  type RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { type Author, findAuthors, findCreators } from "../db";

import {
  type GuardedFieldChange,
  readableAmong,
  readableRecordValue,
  registrationOf,
  withoutReasonGuard,
} from "../domain";
import { createRecordHistoryService, type HistoryPageArgs } from "./recordHistoryService";
import { readPortRows } from "./recordPortService";
import { createReadAccess, createReadHiddenFields } from "./recordAccessReader";

/** Reads the history of a record of any type, its records and their access, for whoever its type allows. */
export interface RecordHistoryReaderService {
  /**
   * Refuses with FORBIDDEN a record type nobody registered; an id that names no record reads as
   * empty, except on a type with a property, which refuses it as it refuses a hidden record.
   */
  readHistory: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    args: HistoryPageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /**
   * The history of each of these records the caller may read, one page each, by id; one read for
   * their subjects and one for their lines however many ids. Refuses as `readHistory` does a
   * record type nobody registered.
   */
  readHistories: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
    args: PageArgs,
  ) => Promise<Map<string, Connection<HistoryLine>>>;
  /**
   * Who made each of these records the caller may read, as its history's CREATED line names them,
   * by id; a record without one, or that the caller may not read, is left out. Never refuses.
   */
  readCreators: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, HistoryAuthor>>;
  /** The records still there among these ids, each marked with its GraphQL type, by id. */
  readRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => Promise<Map<string, LoadedRecord>>;
  /**
   * The lines, in their order, with each value of a field the caller may not read, or that names a
   * record they may not read, hidden: value and label null, its flag set; a line hiding a field
   * the caller may not read, changed or sent unchanged, shows no reason. A record that is gone stays shown only to a caller who
   * reads every record of its type. Never refuses.
   */
  hideOutOfScopeReferences: (
    ctx: SecurityContext,
    lines: readonly HistoryLine[],
  ) => Promise<VisibleHistoryLine[]>;
  /** The ids among these whose records the caller may read; a record that is gone only with a read reaching every record. */
  filterReadable: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => Promise<string[]>;
  /** The current email of each author among these users who still exists, by user id. */
  readAuthors: (userIds: readonly string[]) => Promise<Map<string, Author>>;
  /** What the caller may do to each of these records, by id, as `AnyRecord.access` shows it. */
  readAccess: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, { canUpdate: boolean; canDelete: boolean; editableFields: string[] }>>;
  /** The fields of each of these records whose values, now or in its history, the caller may not read. */
  readHiddenFields: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, ReadonlySet<string>>>;
}

/** A field change as a reader sees it: a value naming a record they may not read is hidden. */
export type VisibleFieldChange = FieldChange & { oldHidden: boolean; newHidden: boolean };

/** A history line as a reader sees it. */
export type VisibleHistoryLine = Omit<HistoryLine, "changes"> & { changes: VisibleFieldChange[] };

/**
 * A record as `RecordChange.record` returns it, marked with its GraphQL type; a `RecordRow`, which
 * several record types share, also with its record type, as the port reads it.
 */
export type LoadedRecord = { __typename: string; id: string; recordType?: RecordType };

const historyRefusal = () => new ApplicationError("FORBIDDEN", "You cannot read this history.");

export function createRecordHistoryReaderService(
  orm: Orm,
  registry: RecordTypeRegistry,
): RecordHistoryReaderService {
  const history = createRecordHistoryService();
  const readAccess = createReadAccess(registry);
  const requireRegistration = (recordType: RecordType) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) throw historyRefusal();
    return registration;
  };
  return {
    readHistory: async (ctx, recordType, recordId, args) => {
      const registration = requireRegistration(recordType);
      const canonicalId = registration.canonicalId(recordId);
      if ("readableIds" in registration) {
        return ownHistory(ctx, orm, recordType, registration, canonicalId, args);
      }
      const { object } = registration.permissions;
      if (registration.property) {
        return propertyHistory(ctx, orm, recordType, registration, canonicalId, args);
      }
      // A record that is gone has no subject: only a caller who reads every record reads its history.
      const subject =
        canonicalId === null
          ? undefined
          : (await registration.subjectsOf([canonicalId])).get(canonicalId);
      if (subject) {
        await ctx.requireInScope(object, "read", subject);
      } else {
        ctx.requireEveryRecord(object, "read");
      }
      if (canonicalId === null)
        return { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };
      const page = await history.read(
        orm,
        recordType,
        canonicalId,
        await withHiddenIgnored(ctx, registration, canonicalId, args, subject),
      );
      await requireStillReadable(ctx, registration, canonicalId);
      return page;
    },
    readHistories: async (ctx, recordType, recordIds, args) => {
      const registration = requireRegistration(recordType);
      const isReadable = await readableAmong(ctx, registration, recordIds);
      const pages = await history.readPages(orm, recordType, recordIds.filter(isReadable), args);
      // Checked again once read, as in `readHistory`.
      const stillReadable = await readableAmong(ctx, registration, [...pages.keys()]);
      return new Map([...pages].filter(([id]) => stillReadable(id)));
    },
    readCreators: async (ctx, recordType, recordIds) => {
      const registration = registrationOf(registry, recordType);
      if (!registration) return new Map();
      const isReadable = await readableAmong(ctx, registration, recordIds);
      const readable = recordIds.filter(isReadable);
      if (!readable.length) return new Map();
      const creators = await findCreators(orm, recordType, readable);
      // Checked again once read, as in `readHistory`.
      const stillReadable = await readableAmong(ctx, registration, [...creators.keys()]);
      return new Map([...creators].filter(([id]) => stillReadable(id)));
    },
    readRecords: async (ctx, recordType, ids) => {
      const registration = requireRegistration(recordType);
      // A row is shown as the port's checked read shows it, every field, as `recordsByIds` does.
      const { port } = registration;
      if (registration.graphqlType === "RecordRow" && port) {
        const fields = port.fields.map(({ name }) => name);
        const rows = await readPortRows(ctx, { recordType, registration, port }, ids, fields);
        return new Map(rows.map((row) => [row.id, { ...row, __typename: "RecordRow" }]));
      }
      let readable: Iterable<readonly [string, unknown]>;
      if ("permissions" in registration && registration.property) {
        const { property, permissions } = registration;
        const canonical = ids.filter((id) => registration.canonicalId(id) === id);
        if (canonical.length === 0) return new Map();
        const [reach, rows] = await Promise.all([
          recordPropertyReach(ctx, property, permissions.object, "read"),
          property.readRecords(canonical),
        ]);
        readable = [...rows].flatMap(([id, row]) =>
          readableRecordValue(reach, row) ? [[id, row.record] as const] : [],
        );
      } else {
        const [isReadable, records] = await Promise.all([
          readableAmong(ctx, registration, ids),
          registration.loadRecords(ids),
        ]);
        readable = [...records].filter(([id]) => isReadable(id));
      }
      return new Map(
        [...readable].map(([id, record]) => [
          id,
          { ...(record as { id: string }), __typename: registration.graphqlType },
        ]),
      );
    },
    hideOutOfScopeReferences: async (ctx, lines) => {
      const referencedIds = new Map<RecordType, Set<string>>();
      for (const line of lines) {
        for (const { field, oldValue, newValue } of line.changes) {
          const type = registrationOf(registry, line.recordType)?.references?.[field];
          if (!type) continue;
          const ids = referencedIds.get(type) ?? new Set<string>();
          for (const id of [oldValue, newValue]) if (id !== null) ids.add(id);
          referencedIds.set(type, ids);
        }
      }
      const readable = new Map<RecordType, (id: string) => boolean>();
      for (const [type, ids] of referencedIds) {
        readable.set(type, await readableAmong(ctx, registrationOf(registry, type), [...ids]));
      }
      const hidden = await hiddenFieldsOf(ctx, registry, lines);
      return lines.map((line) => {
        const hides = (field: string) => hidden(line).has(field);
        return {
          ...line,
          // A reason may name a hidden value, sent unchanged too, so a line hiding one shows none.
          reason: line.changes.some(
            ({ field, reasonGuard }: GuardedFieldChange) =>
              hides(field) || reasonGuard?.some(hides),
          )
            ? null
            : line.reason,
          changes: line.changes.map((stored: GuardedFieldChange & Partial<VisibleFieldChange>) => {
            const change = withoutReasonGuard(stored);
            const type = registrationOf(registry, line.recordType)?.references?.[change.field];
            const shown = (id: string | null) =>
              !hides(change.field) && (id === null || !type || readable.get(type)!(id));
            // A line hidden once, as the records handle returns it, stays hidden.
            const oldShown = !change.oldHidden && shown(change.oldValue);
            const newShown = !change.newHidden && shown(change.newValue);
            return {
              ...change,
              ...(oldShown ? {} : { oldValue: null, oldLabel: null }),
              ...(newShown ? {} : { newValue: null, newLabel: null }),
              oldHidden: !oldShown,
              newHidden: !newShown,
            };
          }),
        };
      });
    },
    filterReadable: async (ctx, recordType, ids) => {
      const isReadable = await readableAmong(ctx, requireRegistration(recordType), ids);
      return ids.filter(isReadable);
    },
    readAuthors: (userIds) => findAuthors(orm, userIds),
    readAccess,
    readHiddenFields: createReadHiddenFields(registry),
  };
}

async function ownHistory(
  ctx: SecurityContext,
  orm: Orm,
  recordType: RecordType,
  registration: Extract<RecordTypeRegistration, { readableIds: unknown }>,
  canonicalId: string | null,
  args: HistoryPageArgs,
): Promise<Connection<HistoryLine>> {
  const history = createRecordHistoryService();
  const readable = canonicalId && (await registration.readableIds(ctx, [canonicalId]));
  if (!readable || !readable.has(canonicalId)) throw historyRefusal();
  const page = await history.read(
    orm,
    recordType,
    canonicalId,
    await withHiddenIgnored(ctx, registration, canonicalId, args),
  );
  await requireStillReadable(ctx, registration, canonicalId);
  return page;
}

async function propertyHistory(
  ctx: SecurityContext,
  orm: Orm,
  recordType: RecordType,
  registration: Extract<RecordTypeRegistration, { permissions: unknown }>,
  canonicalId: string | null,
  args: HistoryPageArgs,
): Promise<Connection<HistoryLine>> {
  const history = createRecordHistoryService();
  const { property } = registration;
  if (!property || canonicalId === null) throw historyRefusal();
  const [reach, rows] = await Promise.all([
    recordPropertyReach(ctx, property, registration.permissions.object, "read"),
    property.readRecords([canonicalId]),
  ]);
  const row = rows.get(canonicalId);
  if (!readableRecordValue(reach, row)) throw historyRefusal();
  const page = await history.read(
    orm,
    recordType,
    canonicalId,
    await withHiddenIgnored(ctx, registration, canonicalId, args, row?.subject ?? undefined),
  );
  await requireStillReadable(ctx, registration, canonicalId);
  return page;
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
  subject?: Subject,
): Promise<HistoryPageArgs> {
  if (!args.changingAnyOf && !args.changingNoneOf) return args;
  const known = subject === undefined ? undefined : new Map([[recordId, subject]]);
  const hidden = await registration.hiddenFields?.(ctx, [recordId], known);
  return { ...args, ignoring: [...(hidden?.get(recordId) ?? [])] };
}

/** The fields whose values the caller may not read on each line's record; one read per record type. */
async function hiddenFieldsOf(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  lines: readonly HistoryLine[],
): Promise<(line: HistoryLine) => ReadonlySet<string>> {
  const hidden = new Map<RecordType, Map<string, ReadonlySet<string>>>();
  for (const type of new Set(lines.map(({ recordType }) => recordType))) {
    const recordIds = [
      ...new Set(lines.flatMap((line) => (line.recordType === type ? [line.recordId] : []))),
    ];
    const read = await registrationOf(registry, type)?.hiddenFields?.(ctx, recordIds);
    if (read) hidden.set(type, read);
  }
  return (line) => hidden.get(line.recordType)?.get(line.recordId) ?? NOTHING_HIDDEN;
}

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();
