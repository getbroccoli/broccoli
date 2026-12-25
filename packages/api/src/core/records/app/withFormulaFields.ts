import { ApplicationError } from "@getbroccoli/sdk";
import type {
  FieldDescription,
  PortRecord,
  RecordPort,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { registrationOf } from "../domain";

/**
 * The registry with each port that declares formula fields filling their values on every record it
 * lists or reads, from the linked record its path names, read through the linked type's port with
 * the reader's own rights; a reader who may not read the linked record sees the value empty.
 */
export function withFormulaFields(registry: RecordTypeRegistry): RecordTypeRegistry {
  return Object.fromEntries(
    Object.entries(registry).map(([type, registration]) => [
      type,
      registration?.port && formulasOf(registration.port).length > 0
        ? { ...registration, port: formulaPort(registration.port, registry) }
        : registration,
    ]),
  );
}

/** These values but the type's formula fields, which a save drops as they read the linked record. */
export function withoutFormulaFields(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const fields = registrationOf(registry, recordType)?.port?.fields ?? [];
  const names = new Set(formulaFieldsAmong(fields, values).map(({ name }) => name));
  return Object.fromEntries(Object.entries(values).filter(([field]) => !names.has(field)));
}

/** The refusal of a save of formula fields alone, so it never answers "saved" for a value it left. */
export function comesFromLinked(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  values: Readonly<Record<string, unknown>>,
): ApplicationError {
  const fields = registrationOf(registry, recordType)?.port?.fields ?? [];
  const refused = formulaFieldsAmong(fields, values).map(({ name, label, formula }) => {
    const link = formula!.split(".")[0];
    const linked = fields.find((field) => field.name === link)?.label ?? "record";
    const message = `${label} comes from the linked ${linked}. Change it there.`;
    return { field: name, code: "not_editable", message };
  });
  const message = refused.map((each) => each.message).join(" ");
  return new ApplicationError("INVALID_INPUT", message, refused);
}

function formulaFieldsAmong(
  fields: readonly FieldDescription[],
  values: Readonly<Record<string, unknown>>,
): FieldDescription[] {
  return fields.filter(({ name, formula }) => formula && name in values);
}

/** A formula field by its name, the link field its path starts with and the linked field it reads. */
interface Formula {
  name: string;
  link: string;
  field: string;
}

function formulasOf(port: RecordPort): Formula[] {
  return port.fields.flatMap(({ name, formula }) => {
    const [link, field] = formula?.split(".") ?? [];
    return link && field ? [{ name, link, field }] : [];
  });
}

function formulaPort<Port extends RecordPort>(port: Port, registry: RecordTypeRegistry): Port {
  const fill = (ctx: SecurityContext, records: readonly PortRecord[]) =>
    withFormulaValues(ctx, port, records, registry);
  return {
    ...port,
    list: async (ctx, args) => {
      const page = await port.list(ctx, args);
      const nodes = await fill(
        ctx,
        page.edges.map(({ node }) => node),
      );
      return { ...page, edges: page.edges.map((edge, i) => ({ ...edge, node: nodes[i]! })) };
    },
    read: async (ctx, ids) => {
      const entries = [...(await port.read(ctx, ids))];
      const records = await fill(
        ctx,
        entries.map(([, record]) => record),
      );
      return new Map(entries.map(([key], i) => [key, records[i]!]));
    },
  };
}

/** The records with each formula field's value, reading each link's records once for all of them. */
async function withFormulaValues(
  ctx: SecurityContext,
  port: RecordPort,
  records: readonly PortRecord[],
  registry: RecordTypeRegistry,
): Promise<PortRecord[]> {
  const formulas = formulasOf(port);
  const links = [...new Set(formulas.map(({ link }) => link))];
  const linked = new Map(
    await Promise.all(
      links.map(
        async (link) => [link, await readLinked(ctx, port, link, records, registry)] as const,
      ),
    ),
  );
  return records.map((record) => ({
    ...record,
    values: {
      ...record.values,
      ...Object.fromEntries(
        formulas.map(({ name, link, field }) => [
          name,
          linked.get(link)!.get(String(record.values[link]))?.values[field] ?? null,
        ]),
      ),
    },
  }));
}

/** The records the link field names on these records that the reader may read, by id. */
async function readLinked(
  ctx: SecurityContext,
  port: RecordPort,
  link: string,
  records: readonly PortRecord[],
  registry: RecordTypeRegistry,
): Promise<ReadonlyMap<string, PortRecord>> {
  const to = port.fields.find(({ name }) => name === link)?.to;
  const linkedPort = to ? registrationOf(registry, to as RecordType)?.port : undefined;
  const ids = [
    ...new Set(
      records.flatMap(({ values }) => (typeof values[link] === "string" ? [values[link]] : [])),
    ),
  ];
  if (!linkedPort || ids.length === 0) return new Map();
  return linkedPort.read(ctx, ids);
}
