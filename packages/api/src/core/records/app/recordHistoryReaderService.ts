import { ApplicationError } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { Connection } from "@broccoli/sdk/db";

import { isInRecordScope, type SecurityContext } from "@broccoli/sdk/security";
import type {
  FieldChange,
  HistoryLine,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";
import { findUserEmails } from "../db";
import { createRecordHistoryService, type HistoryPageArgs } from "./recordHistoryService";

/** Reads the history of a record of any type, its records and their access, for whoever its type allows. */
export interface RecordHistoryReaderService {
  /** Refuses with FORBIDDEN a record type nobody registered; an id that names no record reads as empty. */
  readHistory: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    args: HistoryPageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /** The records still there among these ids, each marked with its GraphQL type, by id. */
  readRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => Promise<Map<string, LoadedRecord>>;
  /**
   * The lines, in their order, with each value of a field the caller may not read, or that names a
   * record they may not read, hidden: value and label null, its flag set; a line hiding a field
   * the caller may not read shows no reason. A record that is gone stays shown only to a caller who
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
  readAuthorEmails: (userIds: readonly string[]) => Promise<Map<string, string>>;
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

/** A record as `RecordChange.record` returns it, marked with its GraphQL type. */
export type LoadedRecord = { __typename: string; id: string };

export function createRecordHistoryReaderService(
  orm: Orm,
  registry: RecordTypeRegistry,
): RecordHistoryReaderService {
  const history = createRecordHistoryService();
  const registrationOf = (recordType: RecordType) => {
    const registration = registry[recordType];
    if (!registration) {
      throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
    }
    return registration;
  };
  return {
    readHistory: async (ctx, recordType, recordId, args) => {
      const registration = registrationOf(recordType);
      const canonicalId = registration.canonicalId(recordId);
      if ("readableIds" in registration) {
        const readable = canonicalId && (await registration.readableIds(ctx, [canonicalId]));
        if (!readable || !readable.has(canonicalId)) {
          throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
        }
        return history.read(
          orm,
          recordType,
          canonicalId,
          withHiddenIgnored(ctx, registration, args),
        );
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
      return canonicalId === null
        ? { edges: [], pageInfo: { hasNextPage: false, endCursor: null } }
        : history.read(orm, recordType, canonicalId, withHiddenIgnored(ctx, registration, args));
    },
    readRecords: async (ctx, recordType, ids) => {
      const registration = registrationOf(recordType);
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
          const type = registry[line.recordType]?.references?.[field];
          if (!type) continue;
          const ids = referencedIds.get(type) ?? new Set<string>();
          for (const id of [oldValue, newValue]) if (id !== null) ids.add(id);
          referencedIds.set(type, ids);
        }
      }
      const readable = new Map<RecordType, (id: string) => boolean>();
      for (const [type, ids] of referencedIds) {
        readable.set(type, await readableAmong(ctx, registry[type], [...ids]));
      }
      const hidden = hiddenFieldsOf(ctx, registry, lines);
      return lines.map((line) => {
        const hides = (field: string) => hidden.get(line.recordType)!.has(field);
        return {
          ...line,
          // A reason may name a hidden value, so a line hiding one shows none.
          reason: line.changes.some(({ field }) => hides(field)) ? null : line.reason,
          changes: line.changes.map((change: FieldChange & Partial<VisibleFieldChange>) => {
            const type = registry[line.recordType]?.references?.[change.field];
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
      const isReadable = await readableAmong(ctx, registrationOf(recordType), ids);
      return ids.filter(isReadable);
    },
    readAuthorEmails: (userIds) => findUserEmails(orm, userIds),
    readAccess: async (ctx, recordType, recordIds) => {
      const registration = registrationOf(recordType);
      if ("readableIds" in registration) {
        const editableFields = [...(registration.editableFields ?? [])];
        // Without a field to change, its records are read-only, with no read to learn it.
        const editable =
          editableFields.length > 0 && registration.editableIds
            ? await registration.editableIds(ctx, recordIds)
            : new Set<string>();
        const access = { canUpdate: true, canDelete: false, editableFields };
        return new Map(recordIds.map((id) => [id, editable.has(id) ? access : NO_ACCESS]));
      }
      const { object, editableFields } = registration.permissions;
      const subjects = await registration.subjectsOf(recordIds);
      const access = await ctx.recordAccess(object, [...new Set(subjects.values())]);
      return new Map(
        recordIds.map((id) => {
          const subject = subjects.get(id);
          const found = subject === undefined ? undefined : access.get(subject);
          if (!found) return [id, NO_ACCESS];
          const { canUpdate, canDelete, writableFields } = found;
          return [
            id,
            {
              // A type with no editable field, such as time off, is never updated.
              canUpdate: canUpdate && editableFields.length > 0,
              canDelete,
              editableFields: editableFields.filter(
                (field) => writableFields === "*" || writableFields.includes(field),
              ),
            },
          ];
        }),
      );
    },
  };
}

/**
 * Which of these ids of one record type the caller may read: by the type's own rule, else by their
 * subjects, or, for a record that is gone, only with a read reaching every record. An unregistered
 * type reads as none.
 */
async function readableAmong(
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
  const scope = await ctx.recordScope(registration.permissions.object, "read");
  // Every record, gone ones too: no subject to read.
  if (scope === "all") return () => true;
  const subjects = await registration.subjectsOf(canonical);
  return (id) => {
    const subject = subjects.get(id);
    return subject !== undefined && isInRecordScope(scope, subject);
  };
}

/** The page arguments with a filter ignoring the fields the caller may not read; no filter, none. */
function withHiddenIgnored(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  args: HistoryPageArgs,
): HistoryPageArgs {
  if (!args.changingAnyOf && !args.changingNoneOf) return args;
  return { ...args, ignoring: [...(registration.hiddenFields?.(ctx) ?? [])] };
}

/** The fields whose values the caller may not read, by each record type among the lines. */
function hiddenFieldsOf(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  lines: readonly HistoryLine[],
): Map<RecordType, ReadonlySet<string>> {
  const types = new Set(lines.map(({ recordType }) => recordType));
  return new Map(
    [...types].map((type) => [type, registry[type]?.hiddenFields?.(ctx) ?? new Set<string>()]),
  );
}

const NO_ACCESS = { canUpdate: false, canDelete: false, editableFields: [] };
