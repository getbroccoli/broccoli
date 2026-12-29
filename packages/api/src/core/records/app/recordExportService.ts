import { csvTextOf } from "@getbroccoli/sdk/csv";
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

import {
  RECORD_EXPORT_CREATED_BY,
  exportFileNameOf,
  fieldValuesOf,
  personIdsOf,
  recordExportCellsOf,
  recordExportColumnsOf,
  recordExportFieldNamesOf,
  type RecordExportColumn,
  type RecordExportLookups,
  type RecordListInput,
} from "../domain";
import { loggedRecordExport, type RecordExportLogger } from "./loggedRecordExport";
import { readLinkTitles } from "./readLinkTitles";
import { readListedRecords } from "./readListedRecords";
import type { RecordHistoryReaderService } from "./recordHistoryReaderService";
import type { ReadEmployeeNames } from "./recordPortService";
import type { ReadEmployeesByUser } from "./recordsHandle";

/** The instance's shared labels, archived included, for the caller. */
export type ReadLabels = (
  ctx: SecurityContext,
  options: { includeArchived?: boolean },
) => Promise<readonly Label[]>;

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
    exportRecords: (ctx, recordType, input) =>
      loggedRecordExport(dependencies.logger, ctx, { recordType }, () =>
        exportFileOf(dependencies, ctx, recordType, input),
      ),
  };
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
  const rows = await readListedRecords(ctx, dependencies.registry, port, input);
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

async function lookupsOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  recordType: RecordType,
  columns: readonly RecordExportColumn[],
  rows: readonly PortRecord[],
): Promise<RecordExportLookups> {
  const fields = columns.flatMap(({ field, currency }) => (field && !currency ? [field] : []));
  const creators: ReadonlyMap<string, HistoryAuthor> = columns.some(
    ({ name, field }) => name === RECORD_EXPORT_CREATED_BY && field === null,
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
    readLinkTitles(ctx, dependencies.registry, fieldValuesOf(fields, rows)),
  ]);
  return { people, labels, links, creators, creatorEmployees, users };
}

async function readablePeopleOf(
  dependencies: RecordExportDependencies,
  ctx: SecurityContext,
  fields: readonly FieldDescription[],
  rows: readonly PortRecord[],
): Promise<Map<string, string>> {
  const ids = personIdsOf(fieldValuesOf(fields, rows));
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

function creatorUserIdsOf(
  creators: ReadonlyMap<string, { kind: string; id: string | null }>,
): string[] {
  const ids = new Set<string>();
  for (const { kind, id } of creators.values()) {
    if ((kind === "SIGNED_IN_USER" || kind === "CONNECTED_AGENT") && id) ids.add(id);
  }
  return [...ids];
}
