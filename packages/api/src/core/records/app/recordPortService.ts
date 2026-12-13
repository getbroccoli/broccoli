import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import type {
  FieldDescription,
  PortRecord,
  RecordPort,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { PermissionObject, SecurityContext } from "@getbroccoli/sdk/security";

import {
  MAX_RECORD_PORT_FIELDS,
  moduleOfRecordType,
  parseRecordListArgs,
  permissionObjectOf,
  type RecordListInput,
  registrationOf,
} from "../domain";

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
    args: PageArgs & RecordListInput & { fields?: readonly string[] | null },
  ) => Promise<Connection<RecordRow>>;
  /** The records among these ids the caller may read, in their order; refuses as `listRecords`. */
  readRecordsByIds: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
    fields?: readonly string[] | null,
  ) => Promise<RecordRow[]>;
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
}

/** A record of a ported type, with the values of the fields asked for, null when empty. */
export interface RecordRow {
  id: string;
  recordType: RecordType;
  title: string;
  values: Record<string, unknown>;
}

export function createRecordPortService(registry: RecordTypeRegistry): RecordPortService {
  const ported = Object.entries(registry).flatMap(([recordType, registration]) =>
    registration?.port ? [{ recordType: recordType as RecordType, registration }] : [],
  );
  return {
    listRecordTypes: async (ctx) => {
      const described = await Promise.all(
        ported.map(async ({ recordType, registration }) => {
          const object = permissionObjectOf(recordType, registration);
          if (!(await hasReadGrant(ctx, object))) return [];
          // A type read by its own rule has no grants that let anyone create its records.
          const canCreate =
            "permissions" in registration && (await ctx.recordScope(object, "create")) !== "none";
          return [{ ...descriptionOf(recordType, registration.port!), canCreate }];
        }),
      );
      return described.flat();
    },
    listRecords: async (ctx, recordType, { fields, filter, titleContains, order, ...page }) => {
      const port = await readablePort(ctx, recordType, registrationOf(registry, recordType));
      if (page.first !== undefined && (page.first < 1 || page.first > PAGE_SIZE_MAX)) {
        throw invalidInput([{ field: "first", code: "out_of_range" }]);
      }
      const shown = shownFields(port, fields);
      const checked = parseRecordListArgs(
        port.fields,
        { filter, titleContains, order },
        {
          employeeId: ctx.user?.employeeId ?? null,
          // The port check made every link reach a registered type.
          canonicalId: (type, id) => registrationOf(registry, type as RecordType)!.canonicalId(id),
        },
      );
      const { edges, pageInfo } = await port.list(ctx, { ...page, ...checked });
      return {
        edges: edges.map(({ cursor, node }) => ({ cursor, node: rowOf(recordType, node, shown) })),
        pageInfo,
      };
    },
    readRecordsByIds: async (ctx, recordType, ids, fields) => {
      if (ids.length > IDS_MAX) throw invalidInput([{ field: "ids", code: "too_many" }]);
      const registration = registrationOf(registry, recordType);
      const port = await readablePort(ctx, recordType, registration);
      const source = { recordType, registration: registration!, port };
      return readPortRows(ctx, source, ids, shownFields(port, fields));
    },
  };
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
const IDS_MAX = 1_000;

/**
 * The rows of a ported type among these ids that its port's checked read returns, each once, in
 * their order, with the `shown` fields' values, null when empty; malformed ids are left out.
 */
export async function readPortRows(
  ctx: SecurityContext,
  { recordType, registration, port }: PortSource,
  ids: readonly string[],
  shown: readonly string[],
): Promise<RecordRow[]> {
  const canonical = [...new Set(ids.flatMap((id) => registration.canonicalId(id) ?? []))];
  const found =
    canonical.length > 0 ? await port.read(ctx, canonical) : new Map<string, PortRecord>();
  return canonical.flatMap((id) => {
    const record = found.get(id);
    return record?.id === id ? [rowOf(recordType, record, shown)] : [];
  });
}

async function hasReadGrant(ctx: SecurityContext, object: PermissionObject): Promise<boolean> {
  return (await ctx.recordScope(object, "read")) !== "none";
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
async function readablePort(
  ctx: SecurityContext,
  recordType: RecordType,
  registration: RecordTypeRegistration | undefined,
): Promise<RecordPort> {
  if (
    !registration?.port ||
    !(await hasReadGrant(ctx, permissionObjectOf(recordType, registration)))
  ) {
    throw new ApplicationError("FORBIDDEN", "You cannot read these records.");
  }
  return registration.port;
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
): Omit<RecordTypeDescription, "canCreate"> {
  return {
    recordType,
    module: moduleOfRecordType(recordType),
    label: port.label,
    labelPlural: port.labelPlural,
    titleField: port.title,
    fields: port.fields,
  };
}
