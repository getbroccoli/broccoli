import { ApplicationError } from "@getbroccoli/sdk";
import type {
  FieldDescription,
  HistoryAuthor,
  Label,
  PortRecord,
  RecordPort,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { csvTextOf } from "../../../utils";
import {
  EXPORT_MAX_ROWS,
  ExportTooManyRowsError,
  RECORD_EXPORT_CREATED_BY,
  exportFileNameOf,
  parseRecordListArgs,
  recordExportCellsOf,
  recordExportColumnsOf,
  recordExportFieldNamesOf,
  registrationOf,
  type RecordExportColumn,
  type RecordExportLookups,
  type RecordListInput,
  type RecordListParsing,
} from "../domain";
import type { RecordHistoryReaderService } from "./recordHistoryReaderService";
import type { ReadEmployeeNames } from "./recordPortService";
import type { ReadEmployeesByUser } from "./recordsHandle";

/** The instance's shared labels, archived included, for the caller. */
export type ReadLabels = (
  ctx: SecurityContext,
  options: { includeArchived?: boolean },
) => Promise<readonly Label[]>;

/** The log lines one export writes: identifiers and outcomes only, never contents. */
export interface RecordExportLogger {
  info: (fields: Record<string, unknown>, message: string) => void;
  warn: (fields: Record<string, unknown>, message: string) => void;
  error: (fields: Record<string, unknown>, message: string) => void;
}

/** What an export reads besides the port's rows: people, labels, links and history authors. */
export interface RecordExportWiring {
  readEmployeesByUser: ReadEmployeesByUser;
  readLabels: ReadLabels;
  reader: Pick<RecordHistoryReaderService, "readCreators" | "readAuthors">;
  logger: RecordExportLogger;
}

/** The conditions and columns one export asks for, as the list names them. */
export interface RecordExportInput {
  filter?: RecordListInput["filter"];
  search?: RecordListInput["search"];
  order?: RecordListInput["order"];
  fields?: readonly string[] | null;
}

/** One CSV export file: its name, its text and how many records it holds. */
export interface RecordExportResult {
  name: string;
  text: string;
  rowCount: number;
}

/** Exports a record type's readable list as a CSV file of at most 10,000 rows. */
export interface RecordExportService {
  exportRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    input: RecordExportInput,
  ) => Promise<RecordExportResult>;
}

/** Everything an export needs from the composition root and the record port service. */
export interface RecordExportDependencies extends RecordExportWiring {
  registry: RecordTypeRegistry;
  readEmployeeNames: ReadEmployeeNames;
  readablePortOf: (ctx: SecurityContext, recordType: RecordType) => Promise<RecordPort>;
}

export function createRecordExportService(
  dependencies: RecordExportDependencies,
): RecordExportService {
  return {
    exportRecords: (ctx, recordType, input) => loggedExport(dependencies, ctx, recordType, input),
  };
}

async function loggedExport(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  recordType: RecordType,
  input: RecordExportInput,
): Promise<RecordExportResult> {
  try {
    const exported = await exportFileOf(dependencies, ctx, recordType, input);
    dependencies.logger.info(
      {
        userId: userIdOf(ctx),
        recordType,
        rowCount: exported.rowCount,
        outcome: "exported",
      },
      "Record export",
    );
    return exported;
  } catch (error) {
    logExportFailure(dependencies.logger, ctx, recordType, error);
    throw error;
  }
}

async function exportFileOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  recordType: RecordType,
  input: RecordExportInput,
): Promise<RecordExportResult> {
  const port = await dependencies.readablePortOf(ctx, recordType);
  const names = recordExportFieldNamesOf(port.fields, input.fields ?? null);
  const columns = recordExportColumnsOf(port.fields, names);
  const checked = parseRecordListArgs(port.fields, input, parsingOf(ctx, dependencies.registry));
  const page = await port.list(ctx, { ...checked, first: EXPORT_MAX_ROWS, after: null });
  if (page.pageInfo.hasNextPage) throw new ExportTooManyRowsError();
  const rows = page.edges.map(({ node }) => node);
  const lookups = await lookupsOf(dependencies, ctx, recordType, columns, rows);
  const table = [
    columns.map(({ label }) => label),
    ...rows.map((row) => recordExportCellsOf(row, columns, lookups)),
  ];
  return {
    name: exportFileNameOf(port.labelPlural),
    text: csvTextOf(table),
    rowCount: rows.length,
  };
}

function parsingOf(ctx: SecurityContext, registry: RecordTypeRegistry): RecordListParsing {
  return {
    employeeId: ctx.user?.employeeId ?? null,
    canonicalId: (type, id) =>
      registrationOf(registry, type as RecordType)?.canonicalId(id) ?? null,
  };
}

async function lookupsOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  recordType: RecordType,
  columns: readonly RecordExportColumn[],
  rows: readonly PortRecord[],
): Promise<RecordExportLookups> {
  const fields = columns.flatMap(({ field, currency }) => (field && !currency ? [field] : []));
  const creators: ReadonlyMap<string, HistoryAuthor> = columns.some(
    ({ name }) => name === RECORD_EXPORT_CREATED_BY,
  )
    ? await dependencies.reader.readCreators(
        ctx,
        recordType,
        rows.map(({ id }) => id),
      )
    : new Map();
  const userIds = creatorUserIdsOf(creators);
  const [people, labels, creatorEmployees, users, links] = await Promise.all([
    readablePeopleOf(dependencies, ctx, fields, rows),
    readableLabelsOf(dependencies, ctx, fields),
    userNamesOf(dependencies, userIds),
    userAccountsOf(dependencies, userIds),
    linkTitlesOf(dependencies, ctx, wantedLinksOf(fields, rows)),
  ]);
  return { people, labels, links, creators, creatorEmployees, users };
}

async function readablePeopleOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  fields: readonly FieldDescription[],
  rows: readonly PortRecord[],
): Promise<Map<string, string>> {
  const ids = personIdsOf(fields, rows);
  return ids.length === 0 ? new Map() : dependencies.readEmployeeNames(ctx, ids);
}

async function readableLabelsOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  fields: readonly FieldDescription[],
): Promise<Map<string, string>> {
  if (!fields.some(({ kind }) => kind === "labels")) return new Map();
  const labels = await dependencies.readLabels(ctx, { includeArchived: true });
  return new Map(labels.map(({ id, name }) => [id, name]));
}

async function userNamesOf(
  dependencies: RecordExportDependencies,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const found = await dependencies.readEmployeesByUser(userIds);
  return new Map([...found].map(([userId, { name }]) => [userId, name]));
}

async function userAccountsOf(
  dependencies: RecordExportDependencies,
  userIds: readonly string[],
): Promise<Map<string, { name: string; email: string }>> {
  if (userIds.length === 0) return new Map();
  const found = await dependencies.reader.readAuthors(userIds);
  return new Map([...found].map(([userId, { name, email }]) => [userId, { name, email }]));
}

function personIdsOf(fields: readonly FieldDescription[], rows: readonly PortRecord[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    for (const field of fields) {
      const value = row.values[field.name];
      if (field.kind === "person" && typeof value === "string") ids.add(value);
      if (field.kind === "people" && Array.isArray(value)) {
        for (const id of value) if (typeof id === "string") ids.add(id);
      }
    }
  }
  return [...ids];
}

function wantedLinksOf(
  fields: readonly FieldDescription[],
  rows: readonly PortRecord[],
): Map<RecordType, Set<string>> {
  const wanted = new Map<RecordType, Set<string>>();
  for (const field of fields) {
    if (field.kind !== "link" || !field.to) continue;
    const recordType = field.to as RecordType;
    const ids = wanted.get(recordType) ?? new Set<string>();
    for (const row of rows) {
      const value = row.values[field.name];
      if (typeof value === "string") ids.add(value);
    }
    if (ids.size > 0) wanted.set(recordType, ids);
  }
  return wanted;
}

async function linkTitlesOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  wanted: ReadonlyMap<RecordType, ReadonlySet<string>>,
): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  for (const [targetType, rawIds] of wanted) {
    const registration = registrationOf(dependencies.registry, targetType);
    const port = registration?.port;
    if (!registration || !port) continue;
    const canonicalByRaw = new Map(
      [...rawIds].flatMap((raw) => {
        const canonical = registration.canonicalId(raw);
        return canonical ? [[raw, canonical] as const] : [];
      }),
    );
    const ids = [...new Set(canonicalByRaw.values())];
    if (ids.length === 0) continue;
    const found = await readTargets(ctx, port, ids);
    for (const [raw, canonical] of canonicalByRaw) {
      const record = found.get(canonical);
      if (record?.id === canonical) titles.set(`${targetType}:${raw}`, record.title);
    }
  }
  return titles;
}

async function readTargets(
  ctx: SecurityContext,
  port: RecordPort,
  ids: readonly string[],
): Promise<Map<string, PortRecord>> {
  try {
    return await port.read(ctx, ids);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return new Map();
    throw error;
  }
}

function creatorUserIdsOf(
  creators: ReadonlyMap<string, { kind: string; id: string | null }>,
): string[] {
  const ids = new Set<string>();
  for (const { kind, id } of creators.values()) {
    if ((kind === "SIGNED_IN_USER" || kind === "CONNECTED_AGENT") && id) ids.add(id);
  }
  return [...ids];
}

function userIdOf(ctx: SecurityContext): string | null {
  return ctx.user?.userId ?? null;
}

function logExportFailure(
  logger: RecordExportLogger,
  ctx: SecurityContext,
  recordType: RecordType,
  error: unknown,
): void {
  const ids = { userId: userIdOf(ctx), recordType };
  if (error instanceof ExportTooManyRowsError) {
    logger.warn({ ...ids, outcome: "refused", code: error.code }, "Record export refused");
  } else if (error instanceof ApplicationError) {
    logger.warn({ ...ids, outcome: "refused", code: error.code }, "Record export refused");
  } else {
    logger.error({ ...ids, outcome: "failed" }, "Record export failed");
  }
}
