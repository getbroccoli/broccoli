import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";

import {
  isInRecordScope,
  isWritableField,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";
import type {
  FieldChange,
  HistoryAuthor,
  HistoryLine,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { type Author, findAuthors, findCreators } from "../db";

import {
  type GuardedFieldChange,
  readableAmong,
  registrationOf,
  withoutReasonGuard,
} from "../domain";
import { createRecordHistoryService, type HistoryPageArgs } from "./recordHistoryService";
import { readPortRows } from "./recordPortService";

/** Reads the history of a record of any type, its records and their access, for whoever its type allows. */
export interface RecordHistoryReaderService {
  /** Refuses with FORBIDDEN a record type nobody registered; an id that names no record reads as empty. */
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

export function createRecordHistoryReaderService(
  orm: Orm,
  registry: RecordTypeRegistry,
): RecordHistoryReaderService {
  const history = createRecordHistoryService();
  const requireRegistration = (recordType: RecordType) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) {
      throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
    }
    return registration;
  };
  return {
    readHistory: async (ctx, recordType, recordId, args) => {
      const registration = requireRegistration(recordType);
      const canonicalId = registration.canonicalId(recordId);
      if ("readableIds" in registration) {
        const readable = canonicalId && (await registration.readableIds(ctx, [canonicalId]));
        if (!readable || !readable.has(canonicalId)) {
          throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
        }
        const page = await history.read(
          orm,
          recordType,
          canonicalId,
          await withHiddenIgnored(ctx, registration, canonicalId, args),
        );
        await requireStillReadable(ctx, registration, canonicalId);
        return page;
      }
      const { object } = registration.permissions;
      // A record that is gone has no subject: only a caller who reads every record reads its history.
      const subject =
        canonicalId && (await registration.subjectsOf([canonicalId])).get(canonicalId);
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
        await withHiddenIgnored(ctx, registration, canonicalId, args, subject || undefined),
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
      const [isReadable, records] = await Promise.all([
        readableAmong(ctx, registration, ids),
        registration.loadRecords(ids),
      ]);
      return new Map(
        [...records]
          .filter(([id]) => isReadable(id))
          .map(([id, record]) => [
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
    readAccess: async (ctx, recordType, recordIds) => {
      const registration = requireRegistration(recordType);
      if ("readableIds" in registration) {
        const editableFields = [...(registration.editableFields ?? [])];
        // Without a field to change, its records are read-only, with no read to learn it.
        const editable =
          editableFields.length > 0 && registration.editableIds
            ? await registration.editableIds(ctx, recordIds)
            : new Set<string>();
        const deletable = registration.deletableIds
          ? await registration.deletableIds(ctx, recordIds)
          : new Set<string>();
        return new Map(
          recordIds.map((id) => [
            id,
            ownAccessOf(editable.has(id), deletable.has(id), editableFields),
          ]),
        );
      }
      const { object, editableFields, sensitiveFields = [] } = registration.permissions;
      const subjects = await registration.subjectsOf(recordIds);
      const access = await ctx.recordAccess(object, [...new Set(subjects.values())]);
      const sensitiveScopes = await Promise.all(
        sensitiveFields.map((field) => ctx.sensitiveFieldScope(object, "update", field)),
      );
      return new Map(
        recordIds.map((id) => {
          const subject = subjects.get(id);
          const found = subject === undefined ? undefined : access.get(subject);
          if (!found) return [id, NO_ACCESS];
          const { canUpdate, canDelete, writableFields } = found;
          // "*" never reaches a sensitive field: only grants naming it do.
          const sensitive = sensitiveFields.filter((_, index) =>
            isInRecordScope(sensitiveScopes[index]!, subject!),
          );
          return [
            id,
            {
              // A type with no editable field, such as time off, is never updated.
              canUpdate: canUpdate && editableFields.length > 0,
              canDelete,
              editableFields: [
                ...editableFields.filter((field) => isWritableField(writableFields, field)),
                ...sensitive,
              ],
            },
          ];
        }),
      );
    },
  };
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
  if (!(await readableAmong(ctx, registration, [recordId]))(recordId)) {
    throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
  }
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

const NO_ACCESS = { canUpdate: false, canDelete: false, editableFields: [] };

/** What a caller with its own reading rule may do to a record; no change worth naming is no access. */
function ownAccessOf(canUpdate: boolean, canDelete: boolean, editableFields: readonly string[]) {
  if (!canUpdate && !canDelete) return NO_ACCESS;
  return { canUpdate, canDelete, editableFields: canUpdate ? [...editableFields] : [] };
}
