import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Connection, PageArgs, Tx } from "@getbroccoli/sdk/db";
import { RECORD_GROUPS_MAX } from "@getbroccoli/sdk/records";
import type {
  FieldDescription,
  PortRecord,
  RecordPort,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { RecordAction, SecurityContext } from "@getbroccoli/sdk/security";

import {
  MAX_RECORD_PORT_FIELDS,
  moduleOfRecordType,
  orderedGroups,
  parseRecordListArgs,
  permissionObjectOf,
  type RecordGroupRow,
  type RecordListInput,
  type RecordListParsing,
  registrationOf,
} from "../domain";
import {
  createRecordExportService,
  type RecordExportInput,
  type RecordExportResult,
  type RecordExportWiring,
} from "./recordExportService";

/**
 * The full name of each employee the caller may read, by employee id; other ids are left out.
 */
export type ReadEmployeeNames = (
  ctx: SecurityContext,
  employeeIds: readonly string[],
) => Promise<Map<string, string>>;

/** Lists and reads the records of every record type that offers the port, as the caller may read them. */
export interface RecordPortService {
  /** The ported record types the caller has a read grant on. */
  listRecordTypes: (ctx: SecurityContext) => Promise<RecordTypeDescription[]>;
  /**
   * One page of a type's records the caller may read that meet the filters, in the order asked,
   * with only `fields` among their values when given. Refuses with FORBIDDEN a type without a port
   * or any read grant, and as invalid input a page over 100, an unknown field, and a filter or
   * order the port's fields do not allow.
   */
  listRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    args: PageArgs &
      RecordListInput & {
        fields?: readonly string[] | null;
        openOnly?: boolean | null;
      },
  ) => Promise<RecordListPage>;
  /**
   * How many of a type's records the caller may read that meet the filters hold each value of a
   * groupable field, in the order `orderedGroups` gives. Refuses as `listRecords`, and as invalid
   * input a field that is not groupable or one with more than RECORD_GROUPS_MAX values.
   */
  groupRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    args: Pick<RecordListInput, "filter" | "titleContains" | "search"> & { field: string },
  ) => Promise<RecordGroupRow[]>;
  /** The records among these ids the caller may read, in their order; refuses as `listRecords`. */
  readRecordsByIds: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
    fields?: readonly string[] | null,
  ) => Promise<RecordRow[]>;
  /**
   * Up to 10,000 records the caller may read that meet the filters, search and order, as a CSV
   * file named after the type's plural label; refuses as `listRecords`, as an unknown or empty
   * `fields` list, and with `ExportTooManyRowsError` when another record follows the 10,000th.
   */
  exportRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    input: RecordExportInput,
  ) => Promise<RecordExportResult>;
}

/** What the record port service needs besides the registry: names for people and export lookups. */
export interface RecordPortDependencies {
  /** The full name of each employee the caller may read, by id; used for groups and exports. */
  readEmployeeNames?: ReadEmployeeNames;
  /** The readers and label list `exportRecords` resolves its cells with. */
  exportRecords?: RecordExportWiring;
}

/** A ported record type as screens discover it. */
export interface RecordTypeDescription {
  recordType: RecordType;
  /** The id of the module that registers it, the part of its id before the type's name. */
  module: string;
  label: string;
  labelPlural: string;
  titleField: string;
  fields: readonly FieldDescription[];
  /** Whether the caller's grants let them create its records. */
  canCreate: boolean;
  /** Whether the caller may create its records by importing a spreadsheet. */
  canImport: boolean;
}

/** A record of a ported type, with the values of the fields asked for, null when empty. */
export interface RecordRow {
  id: string;
  recordType: RecordType;
  title: string;
  values: Record<string, unknown>;
}

/** A page of ported records, with the total of every record matching its conditions read on demand. */
export interface RecordListPage extends Connection<RecordRow> {
  /** Counts every readable record matching the page's conditions once when first asked; null without a port count. */
  totalCount: () => Promise<number | null>;
}

export function createRecordPortService(
  registry: RecordTypeRegistry,
  dependencies: RecordPortDependencies = {},
): RecordPortService {
  const readEmployeeNames =
    dependencies.readEmployeeNames ?? (() => Promise.resolve(new Map<string, string>()));
  const exportService = dependencies.exportRecords
    ? createRecordExportService({
        registry,
        readEmployeeNames,
        readablePortOf: (ctx, recordType) =>
          readablePort(ctx, recordType, registrationOf(registry, recordType)),
        ...dependencies.exportRecords,
      })
    : undefined;
  const parsing = (ctx: SecurityContext): RecordListParsing => ({
    employeeId: ctx.user?.employeeId ?? null,
    // The port check made every link reach a registered type.
    canonicalId: (type, id) => registrationOf(registry, type as RecordType)!.canonicalId(id),
  });
  const ported = Object.entries(registry).flatMap(([recordType, registration]) =>
    registration?.port ? [{ recordType: recordType as RecordType, registration }] : [],
  );
  const service: RecordPortService = {
    listRecordTypes: async (ctx) =>
      (
        await Promise.all(
          ported.map(async ({ recordType, registration }) => {
            if (!(await portGranted(ctx, recordType, registration, "read"))) return [];
            const canCreate = await mayCreateSome(ctx, recordType, registration);
            const canImport = canCreate && takesImports(registration);
            const description = descriptionOf(recordType, registration.port!);
            return [{ ...description, canCreate, canImport }];
          }),
        )
      ).flat(),
    listRecords: async (
      ctx,
      recordType,
      { fields, filter, titleContains, search, order, openOnly, ...page },
    ) => {
      const port = await readablePort(ctx, recordType, registrationOf(registry, recordType));
      if (page.first !== undefined && (page.first < 1 || page.first > PAGE_SIZE_MAX)) {
        throw invalidInput([{ field: "first", code: "out_of_range" }]);
      }
      const shown = shownFields(port, fields);
      const checked = parseRecordListArgs(
        port.fields,
        { filter, titleContains, search, order },
        parsing(ctx),
      );
      if (openOnly && port.closedWhen) {
        const { field, values } = port.closedWhen;
        checked.filter = [...(checked.filter ?? []), { field, notIn: values }];
      }
      const { edges, pageInfo } = await port.list(ctx, { ...page, ...checked });
      let total: Promise<number | null> | undefined;
      const count = () =>
        (total ??= port.count
          ? port.count(ctx, {
              filter: checked.filter,
              titleContains: checked.titleContains,
              search: checked.search,
            })
          : Promise.resolve(null));
      return {
        edges: edges.map(({ cursor, node }) => ({ cursor, node: rowOf(recordType, node, shown) })),
        pageInfo,
        totalCount: count,
      };
    },
    groupRecords: async (ctx, recordType, { field, filter, titleContains, search }) => {
      const port = await readablePort(ctx, recordType, registrationOf(registry, recordType));
      const grouped = port.fields.find(({ name }) => name === field);
      if (!grouped?.groupable || !port.groups) {
        throw invalidInput([{ field: "field", code: "not_groupable" }]);
      }
      const checked = parseRecordListArgs(
        port.fields,
        { filter, titleContains, search },
        parsing(ctx),
      );
      const groups = await port.groups(ctx, { ...checked, field });
      if (groups.length > RECORD_GROUPS_MAX) {
        throw invalidInput([{ field: "field", code: "too_many_groups" }]);
      }
      const people =
        grouped.kind === "person"
          ? groups.flatMap(({ value }) => (value === null ? [] : [String(value)]))
          : [];
      return orderedGroups(grouped, groups, await readEmployeeNames(ctx, people));
    },
    readRecordsByIds: async (ctx, recordType, ids, fields) => {
      if (ids.length > MAX_RECORD_READ_IDS)
        throw invalidInput([{ field: "ids", code: "too_many" }]);
      const registration = registrationOf(registry, recordType);
      const port = await readablePort(ctx, recordType, registration);
      const source = { recordType, registration: registration!, port };
      return readPortRows(ctx, source, ids, shownFields(port, fields));
    },
    exportRecords: (ctx, recordType, input) => {
      if (!exportService) throw new Error("Record exports are not configured.");
      return exportService.exportRecords(ctx, recordType, input);
    },
  };
  return service;
}

/** The most records a page holds, so a screen's page stays one bounded read. */
const PAGE_SIZE_MAX = 100;

/** A ported record type: its id, its registration and the registration's port. */
export interface PortSource {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  port: RecordPort;
}

/** The most ids one read by ids takes, as for employees. */
export const MAX_RECORD_READ_IDS = 1_000;

/**
 * The rows of a ported type among these ids that its port's checked read returns, each once, in
 * their order, with the `shown` fields' values, null when empty; malformed ids are left out.
 */
export async function readPortRows(
  ctx: SecurityContext,
  { recordType, registration, port }: PortSource,
  ids: readonly string[],
  shown: readonly string[],
  tx?: Tx,
): Promise<RecordRow[]> {
  const canonical = [...new Set(ids.flatMap((id) => registration.canonicalId(id) ?? []))];
  const found =
    canonical.length > 0 ? await port.read(ctx, canonical, tx) : new Map<string, PortRecord>();
  return canonical.flatMap((id) => {
    const record = found.get(id);
    return record?.id === id ? [rowOf(recordType, record, shown)] : [];
  });
}

/**
 * The type's port and registration, or null when nobody registered it with a port. Its port's read
 * checks what the caller may see, so a description reads its records through that alone.
 */
export function portSourceOf(
  registry: RecordTypeRegistry,
  recordType: RecordType,
): PortSource | null {
  const registration = registrationOf(registry, recordType);
  const port = registration?.port;
  return registration && port ? { recordType, registration, port } : null;
}

/** The type's port; refuses with FORBIDDEN a type without one, or a caller with no read grant on it. */
export async function readablePort(
  ctx: SecurityContext,
  recordType: RecordType,
  registration: RecordTypeRegistration | undefined,
): Promise<RecordPort> {
  if (!registration?.port || !(await portGranted(ctx, recordType, registration, "read"))) {
    throw new ApplicationError("FORBIDDEN", "You cannot read these records.");
  }
  return registration.port;
}

/** Whether the type's records can be imported: Broccoli creates them and judges who reads each. */
export function takesImports(registration: RecordTypeRegistration): boolean {
  return Boolean(registration.create && registration.port && "permissions" in registration);
}

/**
 * Whether the caller may create some record of the type. One with its own reading rules has no
 * subject to judge a new record on, so it asks for the right to create every record.
 */
export async function mayCreateSome(
  ctx: SecurityContext,
  recordType: RecordType,
  registration: RecordTypeRegistration,
): Promise<boolean> {
  if ("permissions" in registration) {
    return portGranted(ctx, recordType, registration, "create");
  }
  if (!registration.create) return false;
  const object = permissionObjectOf(recordType, registration);
  return (await ctx.recordScope(object, "create")) === "all";
}

/** Whether the caller's grants allow `action` on the type's records. */
export async function portGranted(
  ctx: SecurityContext,
  recordType: RecordType,
  registration: RecordTypeRegistration,
  action: RecordAction,
): Promise<boolean> {
  const object = permissionObjectOf(recordType, registration);
  return "permissions" in registration && registration.property
    ? ctx.hasGrant(object, action)
    : (await ctx.recordScope(object, action)) !== "none";
}

/** The fields whose values a row shows: those asked for, or all; refuses a name the port lacks. */
function shownFields(port: RecordPort, fields: readonly string[] | null | undefined): string[] {
  const names = port.fields.map(({ name }) => name);
  if (!fields) return names;
  if (fields.length > MAX_RECORD_PORT_FIELDS) {
    throw invalidInput([{ field: "fields", code: "too_many" }]);
  }
  if (fields.some((field) => !names.includes(field))) {
    throw invalidInput([{ field: "fields", code: "invalid" }]);
  }
  return [...new Set(fields)];
}

function rowOf(recordType: RecordType, record: PortRecord, fields: readonly string[]): RecordRow {
  const values = Object.fromEntries(fields.map((field) => [field, record.values[field] ?? null]));
  return { id: record.id, recordType, title: record.title, values };
}

function descriptionOf(
  recordType: RecordType,
  port: RecordPort,
): Omit<RecordTypeDescription, "canCreate" | "canImport"> {
  return {
    recordType,
    module: moduleOfRecordType(recordType),
    label: port.label,
    labelPlural: port.labelPlural,
    titleField: port.title,
    fields: port.fields,
  };
}
