import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Connection } from "@broccoli/sdk/db";
import type {
  FieldDescription,
  PortRecord,
  RecordListArgs,
  RecordPort,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";
import type { PermissionObject, SecurityContext } from "@broccoli/sdk/security";

import { registrationOf } from "../domain";

/** Lists and reads the records of every record type that offers the port, as the caller may read them. */
export interface RecordPortService {
  /** The ported record types the caller has a read grant on. */
  listRecordTypes: (ctx: SecurityContext) => Promise<RecordTypeDescription[]>;
  /**
   * One page of a type's records the caller may read, with only `fields` among their values when
   * given. Refuses with FORBIDDEN a type without a port or any read grant, a page over 100 and an
   * unknown field as invalid input.
   */
  listRecords: (
    ctx: SecurityContext,
    recordType: RecordType,
    args: RecordListArgs & { fields?: readonly string[] | null },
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
      const readable = await Promise.all(
        ported.map(async ({ registration }) => hasReadGrant(ctx, objectOf(registration))),
      );
      return ported
        .filter((_, index) => readable[index])
        .map(({ recordType, registration }) => descriptionOf(recordType, registration.port!));
    },
    listRecords: async (ctx, recordType, { fields, ...page }) => {
      const port = await readablePort(ctx, registrationOf(registry, recordType));
      if (page.first !== undefined && (page.first < 1 || page.first > PAGE_SIZE_MAX)) {
        throw invalidInput([{ field: "first", code: "out_of_range" }]);
      }
      const shown = shownFields(port, fields);
      const { edges, pageInfo } = await port.list(ctx, page);
      return {
        edges: edges.map(({ cursor, node }) => ({ cursor, node: rowOf(recordType, node, shown) })),
        pageInfo,
      };
    },
    readRecordsByIds: async (ctx, recordType, ids, fields) => {
      if (ids.length > IDS_MAX) throw invalidInput([{ field: "ids", code: "too_many" }]);
      const registration = registrationOf(registry, recordType);
      const port = await readablePort(ctx, registration);
      const source = { recordType, registration: registration!, port };
      return readPortRows(ctx, source, ids, shownFields(port, fields));
    },
  };
}

/** The most records a page holds, so a screen's page stays one bounded read. */
const PAGE_SIZE_MAX = 100;

/** A ported record type: its id, its registration and the registration's port. */
interface PortSource {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  port: RecordPort;
}

/** The most ids one read by ids takes, as for employees. */
const IDS_MAX = 1_000;

/** The most field names one read takes, counted before repeats are dropped. */
const FIELDS_MAX = 100;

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
    return record ? [rowOf(recordType, record, shown)] : [];
  });
}

/** The permission object whose read grants show the type: scoped types' own, or the one the port names. */
function objectOf(registration: RecordTypeRegistration): PermissionObject {
  return "readableIds" in registration
    ? registration.port!.object
    : registration.permissions.object;
}

async function hasReadGrant(ctx: SecurityContext, object: PermissionObject): Promise<boolean> {
  return (await ctx.recordScope(object, "read")) !== "none";
}

/** The type's port; refuses with FORBIDDEN a type without one, or a caller with no read grant on it. */
async function readablePort(
  ctx: SecurityContext,
  registration: RecordTypeRegistration | undefined,
): Promise<RecordPort> {
  if (!registration?.port || !(await hasReadGrant(ctx, objectOf(registration)))) {
    throw new ApplicationError("FORBIDDEN", "You cannot read these records.");
  }
  return registration.port;
}

/** The fields whose values a row shows: those asked for, or all; refuses a name the port lacks. */
function shownFields(port: RecordPort, fields: readonly string[] | null | undefined): string[] {
  const names = port.fields.map(({ name }) => name);
  if (!fields) return names;
  if (fields.length > FIELDS_MAX) throw invalidInput([{ field: "fields", code: "too_many" }]);
  if (fields.some((field) => !names.includes(field))) {
    throw invalidInput([{ field: "fields", code: "invalid" }]);
  }
  return [...new Set(fields)];
}

function rowOf(recordType: RecordType, record: PortRecord, fields: readonly string[]): RecordRow {
  const values = Object.fromEntries(fields.map((field) => [field, record.values[field] ?? null]));
  return { id: record.id, recordType, title: record.title, values };
}

function descriptionOf(recordType: RecordType, port: RecordPort): RecordTypeDescription {
  return {
    recordType,
    module: recordType.slice(0, recordType.lastIndexOf(".")),
    label: port.label,
    labelPlural: port.labelPlural,
    titleField: port.title,
    fields: port.fields,
  };
}
