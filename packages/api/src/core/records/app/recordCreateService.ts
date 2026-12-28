import { ApplicationError, type FieldError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type {
  CreatedRecord,
  FieldDescription,
  RecordCreate,
  RecordPort,
  Records,
  RecordStorage,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { inSavepoint } from "../../db";
import { fieldLimitRefusal, recordFacts, registrationOf } from "../domain";
import { columnsOfField, insertFieldColumns } from "./recordFieldColumns";
import { refusedValues, storageRefusal, unknownField } from "./recordFieldRights";
import {
  type FieldValueReader,
  historyChangeOf,
  labelsOf,
  normalizeFieldValue,
  writableDescriptionOf,
} from "./recordFieldValue";
import { createRecordHistoryService, type RecordHistoryService } from "./recordHistoryService";
import { mayCreateSome } from "./recordPortService";

/** Creates records of the types that declare `create`, for pages, agents, imports and modules. */
export interface RecordCreateService {
  create: Records["create"];
  /**
   * Why each of these rows of an import can't be created, in their order, null for a row that can.
   * It writes nothing, and takes values the import has already read by their field's kind.
   */
  check: (
    ctx: SecurityContext,
    recordType: RecordType,
    rows: readonly Values[],
  ) => Promise<(ApplicationError | null)[]>;
}

export interface RecordCreateDependencies {
  recordTypes: () => RecordTypeRegistry;
  employees: Employees;
  logger: Logger;
  securityForWrite: Records["securityForWrite"];
}

export function createRecordCreateService(
  dependencies: RecordCreateDependencies,
): RecordCreateService {
  const { recordTypes, logger } = dependencies;
  const history = createRecordHistoryService();
  return {
    async create(ctx, tx, { recordType, values }) {
      try {
        const type = creatableOf(recordTypes(), recordType);
        const record = await inSavepoint(tx, (pending) =>
          create(dependencies, history, ctx, pending, type, values),
        );
        logger.info(
          { recordType, recordId: record.id, outcome: "pending_commit" },
          "Record create pending commit",
        );
        return record;
      } catch (error) {
        logRefusal(logger, recordType, error);
        throw error;
      }
    },
    async check(ctx, recordType, rows) {
      const { create, fields } = creatableOf(recordTypes(), recordType);
      const refusals = await create.check?.(
        ctx,
        rows.map((values) => filledIn(fields, values)),
      );
      return rows.map((values, index) => {
        const errors = fields.flatMap(
          (field) => fieldLimitRefusal(field, values[field.name]) ?? [],
        );
        return errors.length > 0 ? refusedValues(errors) : (refusals?.[index] ?? null);
      });
    },
  };
}

type Values = Readonly<Record<string, unknown>>;

/** A type whose records Broccoli creates, with the fields a person fills in. */
interface CreatableType {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  port: RecordPort;
  storage: RecordStorage;
  create: RecordCreate;
  fields: readonly FieldDescription[];
}

function creatableOf(registry: RecordTypeRegistry, recordType: RecordType): CreatableType {
  const registration = registrationOf(registry, recordType);
  const { create, port } = registration ?? {};
  if (!registration || !create || !port?.storage) {
    throw new ApplicationError("INVALID_INPUT", `Broccoli creates no ${recordType} records.`);
  }
  const fields = create.fields.flatMap(
    (name) => port.fields.find((field) => field.name === name) ?? [],
  );
  return { recordType, registration, port, storage: port.storage, create, fields };
}

/** Checks and stores one record, writes its history line, then runs what the type adds. */
async function create(
  { recordTypes, employees, securityForWrite }: RecordCreateDependencies,
  history: RecordHistoryService,
  ctx: SecurityContext,
  tx: Tx,
  type: CreatableType,
  values: Values,
): Promise<CreatedRecord> {
  requireAgentWriteScope(ctx);
  const checked = securityForWrite(ctx, tx);
  if (!(await mayCreateSome(checked, type.recordType, type.registration))) throw cannotCreate(type);
  const reader = { ctx: checked, tx, registry: recordTypes(), employees };
  const given = await givenValues(reader, type, values);
  const [refusal] = (await type.create.check?.(ctx, [given], tx)) ?? [];
  if (refusal) throw refusal;
  const stored = { ...given, ...(await type.create.fill?.(ctx, tx, given)) };
  requireFilledIn(type, stored);
  const id = await insert(tx, type, stored);
  await requireCreated(checked, tx, type, id);
  await appendCreated(history, reader, type, id, stored);
  await type.create.created?.(ctx, tx, { id, values: stored, given });
  return { id, values: stored };
}

/** The values as their columns store them, refusing every field whose value is wrong at once. */
async function givenValues(
  reader: FieldValueReader,
  { fields, port }: CreatableType,
  values: Values,
): Promise<Values> {
  const names = new Set(fields.map(({ name }) => name));
  const unknown = Object.keys(values).find((name) => !names.has(name));
  if (unknown !== undefined) throw unknownField(port.label, unknown);
  const errors: FieldError[] = [];
  const given: Record<string, unknown> = {};
  for (const field of fields) {
    try {
      given[field.name] = await givenValue(reader, field, values[field.name]);
    } catch (error) {
      if (!(error instanceof ApplicationError) || error.fieldErrors.length === 0) throw error;
      errors.push(...error.fieldErrors);
    }
  }
  if (errors.length > 0) throw refusedValues(errors);
  return filledIn(fields, given);
}

/** One field's value as its column stores it, null when it is left blank. */
async function givenValue(reader: FieldValueReader, field: FieldDescription, value: unknown) {
  const writable = writableDescriptionOf(field);
  if (!writable || value === undefined || value === null) return null;
  // `fill` may still set a blank required field, so that is asked for once it has run.
  const normalized = await normalizeFieldValue(reader, { ...writable, required: false }, value);
  const refusal = fieldLimitRefusal(field, normalized);
  if (refusal) throw refusedValues([refusal]);
  return normalized;
}

/** The fields with a value, and each blank one a new record starts with a value in. */
function filledIn(fields: readonly FieldDescription[], values: Values): Values {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field.name] ?? blankValueOf(field);
      return value === undefined ? [] : [[field.name, value]];
    }),
  );
}

/** What a new record holds in a field left blank, when that is not simply nothing. */
function blankValueOf({ kind, default: startsAs }: FieldDescription): unknown {
  if (kind === "boolean") return false;
  return kind === "people" ? [] : startsAs;
}

/** Refuses each blank field a record cannot do without: a required one, and its title. */
function requireFilledIn({ fields, port }: CreatableType, stored: Values): void {
  const blank = fields.filter(
    ({ name, required }) => (required || name === port.title) && !hasValue(stored[name]),
  );
  if (blank.length > 0) {
    throw refusedValues(blank.map(({ name }) => ({ field: name, code: "required" })));
  }
}

function hasValue(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined;
}

async function insert(
  tx: Tx,
  { recordType, storage, port }: CreatableType,
  stored: Values,
): Promise<string> {
  const values = Object.entries(stored).map(([name, newValue]) => {
    const columns = columnsOfField(storage, name);
    if (!columns) throw new Error(`Record type ${recordType} fills ${name}, which has no column`);
    return { columns, newValue };
  });
  try {
    return await insertFieldColumns(tx, storage, values);
  } catch (error) {
    const written = port.fields.filter(({ name }) => hasValue(stored[name]));
    throw storageRefusal(error, { label: port.label, storage }, written) ?? error;
  }
}

/** Judges the create right on the record as stored; a type with its own reading rules has no other. */
async function requireCreated(
  ctx: SecurityContext,
  tx: Tx,
  type: CreatableType,
  id: string,
): Promise<void> {
  const { registration } = type;
  if (!("permissions" in registration)) return;
  const facts = await recordFacts(registration, id, tx);
  if (!facts) throw cannotCreate(type);
  await ctx.requireInScope(registration.permissions.object, "create", facts.subject, facts.record);
}

function cannotCreate({ port }: CreatableType): ApplicationError {
  return new ApplicationError("FORBIDDEN", `You can't add ${port.labelPlural.toLowerCase()}.`);
}

/** Appends one CREATED history line showing what the record's own fields start with. */
async function appendCreated(
  history: RecordHistoryService,
  reader: FieldValueReader,
  { recordType, fields }: CreatableType,
  id: string,
  stored: Values,
): Promise<void> {
  const filled = fields
    .filter(({ name }) => hasValue(stored[name]) && stored[name] !== false)
    .map((description) => ({
      description,
      oldValue: null,
      newValue: stored[description.name],
    }));
  const labels = await labelsOf(reader, filled);
  await history.append(reader.ctx, reader.tx, {
    recordType,
    operation: "CREATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [
      {
        recordId: id,
        changes: filled.map(({ description, newValue }) =>
          historyChangeOf(description, null, newValue, labels),
        ),
      },
    ],
  });
}

function logRefusal(logger: Logger, recordType: RecordType, error: unknown): void {
  const code = error instanceof ApplicationError ? error.code.toLowerCase() : "unexpected";
  if (error instanceof ApplicationError) {
    logger.info({ recordType, outcome: "refused", code }, "Record create refused");
  } else {
    logger.error({ recordType, outcome: "failed", code }, "Record create failed");
  }
}
