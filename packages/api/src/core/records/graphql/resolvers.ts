import DataLoader from "dataloader";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { type GraphqlContext, mutationPayload } from "@getbroccoli/sdk/graphql";
import type { Connection, Transact } from "@getbroccoli/sdk/db";
import {
  type HistoryAuthor,
  type HistoryLine,
  parseRecordType,
  publicRecordType,
  type RecordType,
  type RecordTypeRegistry,
  type Records,
} from "@getbroccoli/sdk/records";

import { opensInline } from "../../files";
import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import { authorResolvers, type ReadEmployeeNamesByUser } from "./authorResolvers";
import { saveFieldResolver } from "./saveFieldResolver";
import type {
  LoadedRecord,
  RecordAttachmentService,
  RecordCloneService,
  RecordHistoryReaderService,
  RecordPortService,
  VisibleHistoryLine,
} from "../app";

/** What the `recordAttachments` query hands its fields: the record it names and what the caller may do. */
export type RecordAttachmentsView = {
  recordType: RecordType;
  recordId: string;
  canChange: boolean;
};

// eslint-disable-next-line broccoli/max-lines-per-function -- a table of the records resolvers.
export function createResolvers(
  registry: RecordTypeRegistry,
  {
    reader,
    cloner,
    port,
    attachments,
    readEmployeeNamesByUser,
    saveField,
    transact,
  }: {
    reader: RecordHistoryReaderService;
    cloner: RecordCloneService;
    port: RecordPortService;
    attachments: RecordAttachmentService;
    readEmployeeNamesByUser: ReadEmployeeNamesByUser;
    saveField: Records["saveField"];
    transact: Transact;
  },
): Resolvers {
  const records = perRequest(
    (context) =>
      new DataLoader<RecordKey, LoadedRecord | null, string>(
        (lines) => loadRecords(reader, context, lines),
        { cacheKeyFn: keyOf },
      ),
  );
  // Every line that leaves the API, from a history page or a mutation, hides what its reader may not see.
  const visibleLines = perRequest(
    (context) =>
      new DataLoader<HistoryLine, VisibleHistoryLine, string>(
        (lines) => reader.hideOutOfScopeReferences(context.getActor(), lines),
        { cacheKeyFn: (line) => line.id },
      ),
  );
  const recordPages = perRequest(() => ({ left: RECORD_PAGES_MAX }));
  // Refuses a `records` selection beyond the request's allowance, before its filters or module.
  const spendRecordPage = (context: GraphqlContext) => {
    const allowance = recordPages(context);
    if (allowance.left === 0) throw invalidInput([{ field: "records", code: "too_many" }]);
    allowance.left -= 1;
  };
  const access = accessLoader(reader);
  const histories = historyLoader(reader);
  const creators = creatorLoader(reader);
  return {
    ...authorResolvers(reader, readEmployeeNamesByUser),
    ...accessResolvers(registry, access),
    Query: {
      recordHistory: (_parent, { recordType, recordId, first, after, ...filter }, context) =>
        reader.readHistory(context.getActor(), readableType(recordType), recordId, {
          first: first ?? undefined,
          after,
          changingAnyOf: filter.changingAnyOf ?? undefined,
          changingNoneOf: filter.changingNoneOf ?? undefined,
        }),
      recordTypes: (_parent, _args, context) => port.listRecordTypes(context.getActor()),
      records: (_parent, { recordType, first, ...args }, context) => {
        spendRecordPage(context);
        return port.listRecords(context.getActor(), readableType(recordType), {
          ...args,
          first: first ?? undefined,
        });
      },
      recordsByIds: (_parent, { recordType, ids, fields }, context) =>
        port.readRecordsByIds(context.getActor(), readableType(recordType), ids, fields),
      recordAttachments: async (_parent, { recordType, recordId }, context) => {
        const type = readableType(recordType);
        const canChange = await attachments.canChange(context.getActor(), type, recordId);
        return { recordType: type, recordId, canChange };
      },
    },
    Mutation: {
      records: () => ({}),
    },
    RecordsMutations: {
      saveField: saveFieldResolver({ saveField, transact, port }),
      clone: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["RecordClonePayload"]>(async () => {
          const recordType = parseRecordType(input.recordType);
          // An id no record type has names nothing to clone.
          if (!recordType) throw invalidInput([{ field: "recordType", code: "not_cloneable" }]);
          return { clone: await cloner.cloneRecord(context.getActor(), { ...input, recordType }) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      deleteAttachment: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["RecordAttachmentDeletePayload"]>(
          async () => ({
            historyLine: await attachments.delete(context.getActor(), input.id),
          }),
          ["NOT_FOUND"],
        ),
    },
    RecordAttachments: {
      attachments: (parent, { first, after }, context) =>
        attachments.list(context.getActor(), parent.recordType, parent.recordId, {
          first,
          after: after ?? undefined,
        }),
    },
    RecordAttachment: {
      opensInline: ({ mimeType }) => opensInline(mimeType),
      record: (attachment, _args, context) => records(context).load(attachment),
    },
    RecordAttachmentDeletePayload: {
      record: (payload, _args, context) =>
        payload.historyLine ? records(context).load(payload.historyLine) : null,
    },
    RecordChange: {
      record: (line, _args, context) => records(context).load(line),
      changes: async (line, _args, context) => (await visibleLines(context).load(line)).changes,
      reason: async (line, _args, context) => (await visibleLines(context).load(line)).reason,
    },
    RecordTypeDescription: {
      recordType: ({ recordType }) => publicRecordType(recordType),
    },
    FieldDescriptionInfo: {
      kind: ({ kind }) => FIELD_KINDS[kind],
      options: ({ options }) => [...(options ?? [])],
      required: ({ required }) => required ?? false,
      default: (field) => field.default ?? null,
      currency: (field) => field.currency ?? null,
      to: ({ to }) => to ?? null,
      filterable: ({ filterable }) => filterable ?? false,
      sortable: ({ sortable }) => sortable ?? false,
    },
    RecordRow: {
      recordType: ({ recordType }) => publicRecordType(recordType),
      valuesJson: ({ values }) => values,
      history: (row, { first, after }, context) =>
        // The field's default page size when a client sends null.
        histories(context).load({
          recordType: row.recordType,
          recordId: row.id,
          first: first ?? 50,
          after,
        }),
      access: (row, _args, context) =>
        access(context).load({ recordType: row.recordType, recordId: row.id }),
      createdBy: (row, _args, context) =>
        creators(context).load({ recordType: row.recordType, recordId: row.id }),
    },
    AnyRecord: {
      // A module names its GraphQL type in its registration; core cannot list them statically.
      __resolveType: (record) => record.__typename as AnyRecordTypeName,
    },
  };
}

/** `AnyRecord.access`, one read per record type and request however many records a list holds. */
function accessLoader(reader: RecordHistoryReaderService) {
  return perRequest(
    (context) =>
      new DataLoader<RecordKey, RecordAccessView, string>(
        async (keys) => {
          const found = new Map<string, RecordAccessView>();
          for (const [recordType, ofType] of Map.groupBy(keys, (key) => key.recordType)) {
            const ids = ofType.map((key) => key.recordId);
            const read = await reader.readAccess(context.getActor(), recordType, ids);
            for (const [id, view] of read) found.set(keyOf({ recordType, recordId: id }), view);
          }
          return keys.map((key) => found.get(keyOf(key))!);
        },
        { cacheKeyFn: keyOf },
      ),
  );
}

/** `RecordRow.createdBy`: one read per record type, however many rows a page holds. */
function creatorLoader(reader: RecordHistoryReaderService) {
  return perRequest(
    (context) =>
      new DataLoader<RecordKey, HistoryAuthor | null, string>(
        async (keys) => {
          const found = new Map<string, HistoryAuthor>();
          for (const [recordType, ofType] of Map.groupBy(keys, (key) => key.recordType)) {
            const ids = ofType.map((key) => key.recordId);
            const read = await reader.readCreators(context.getActor(), recordType, ids);
            for (const [id, author] of read) found.set(keyOf({ recordType, recordId: id }), author);
          }
          return keys.map((key) => found.get(keyOf(key)) ?? null);
        },
        { cacheKeyFn: keyOf },
      ),
  );
}

/**
 * The most `records` pages one request may list, each bounded on its own, so aliases cannot
 * multiply a page's filters and read; a screen shows a few lists at once.
 */
const RECORD_PAGES_MAX = 20;

/** The most history lines one request's `RecordRow.history` selections may ask for, as one history page may. */
const HISTORY_LINES_MAX = 10_000;

/**
 * `RecordRow.history`: one read per record type and page arguments, however many rows a page
 * holds. One allowance per request: each distinct page counts its `first` lines once, and asking
 * for more than the allowance is refused before any history is read.
 */
function historyLoader(reader: RecordHistoryReaderService) {
  return perRequest((context) => {
    let allowance = HISTORY_LINES_MAX;
    return new DataLoader<HistoryKey, Connection<HistoryLine>, string>(
      async (keys) => {
        const pages = [
          ...Map.groupBy(keys, (key) => historyKeyOf({ ...key, recordId: "" })).values(),
        ];
        // A page size out of range is refused as its own error, so it spends nothing.
        const asked = keys
          .filter(({ first }) => first >= 1 && first <= HISTORY_LINES_MAX)
          .reduce((sum, { first }) => sum + first, 0);
        if (asked > allowance) {
          return keys.map(() => invalidInput([{ field: "first", code: "out_of_range" }]));
        }
        allowance -= asked;
        const found = new Map<string, Connection<HistoryLine> | Error>();
        for (const page of pages) {
          const { recordType, first, after } = page[0]!;
          const ids = page.map(({ recordId }) => recordId);
          try {
            const read = await reader.readHistories(context.getActor(), recordType, ids, {
              first,
              after,
            });
            for (const [recordId, connection] of read) {
              found.set(historyKeyOf({ recordType, recordId, first, after }), connection);
            }
          } catch (error) {
            // An invalid page refuses only the selections that asked for it.
            for (const key of page) found.set(historyKeyOf(key), error as Error);
          }
        }
        // A row the caller may not read the history of is refused, as `recordHistory` refuses it.
        return keys.map(
          (key) =>
            found.get(historyKeyOf(key)) ??
            new ApplicationError("FORBIDDEN", "You cannot read this history."),
        );
      },
      { cacheKeyFn: historyKeyOf },
    );
  });
}

/** One record's history page, as `RecordRow.history` asks for it. */
type HistoryKey = RecordKey & { first: number; after: string | null | undefined };

function historyKeyOf({ recordType, recordId, first, after }: HistoryKey): string {
  return JSON.stringify([recordType, first, after ?? null, recordId]);
}

/**
 * `access` on each registered GraphQL type but `RecordRow`, whose rows name their own record type;
 * core cannot name the types statically.
 */
function accessResolvers(
  registry: RecordTypeRegistry,
  access: ReturnType<typeof accessLoader>,
): Resolvers {
  return Object.fromEntries(
    Object.entries(registry).flatMap(([recordType, registration]) =>
      registration.graphqlType === "RecordRow"
        ? []
        : [
            [
              registration.graphqlType,
              {
                access: (record: { id: string }, _args: unknown, context: GraphqlContext) =>
                  access(context).load({
                    recordType: recordType as RecordType,
                    recordId: record.id,
                  }),
              },
            ],
          ],
    ),
  );
}

/** The records the lines are about, in their order: one query per record type, not one per line. */
async function loadRecords(
  reader: RecordHistoryReaderService,
  context: GraphqlContext,
  lines: readonly RecordKey[],
): Promise<(LoadedRecord | null)[]> {
  const idsByType = Map.groupBy(lines, (line) => line.recordType);
  const loaded = new Map<string, LoadedRecord>();
  for (const [recordType, ofType] of idsByType) {
    const found = await reader.readRecords(
      context.getActor(),
      recordType,
      ofType.map((line) => line.recordId),
    );
    for (const [id, record] of found) loaded.set(`${recordType}:${id}`, record);
  }
  return lines.map((line) => loaded.get(keyOf(line)) ?? null);
}

/** One record of one type, as history lines and access reads name it. */
type RecordKey = Pick<HistoryLine, "recordType" | "recordId">;

function keyOf({ recordType, recordId }: RecordKey): string {
  return `${recordType}:${recordId}`;
}

/** What `AnyRecord.access` shows. */
type RecordAccessView = { canUpdate: boolean; canDelete: boolean; editableFields: string[] };

/**
 * The stored record type a client names; one no type could have reads as a type nobody registered,
 * which every read refuses.
 */
function readableType(publicId: string): RecordType {
  const recordType = parseRecordType(publicId);
  if (!recordType) throw new ApplicationError("FORBIDDEN", "You cannot read these records.");
  return recordType;
}

const FIELD_KINDS = {
  text: "TEXT",
  number: "NUMBER",
  date: "DATE",
  boolean: "BOOLEAN",
  choice: "CHOICE",
  person: "PERSON",
  people: "PEOPLE",
  link: "LINK",
  markdown: "MARKDOWN",
} as const;

/** The GraphQL types that implement `AnyRecord`, as the generated resolver types list them. */
type AnyRecordTypeName = Extract<
  Awaited<ReturnType<NonNullable<NonNullable<Resolvers["AnyRecord"]>["__resolveType"]>>>,
  string
>;
