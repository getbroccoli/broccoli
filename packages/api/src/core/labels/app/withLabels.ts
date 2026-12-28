import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type {
  FieldDescription,
  PortRecord,
  RecordCountArgs,
  RecordGroupArgs,
  RecordListArgs,
  RecordPort,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";

import { recordLabelRepository } from "../db";

/** Adds the built-in label field to each participating port, with batched reads and SQL filters. */
export function withLabels(recordTypes: RecordTypeRegistry, orm: Orm): RecordTypeRegistry {
  return Object.fromEntries(
    Object.entries(recordTypes).map(([type, registration]) => [
      type,
      registration?.labels && registration.port
        ? { ...registration, port: labelPort(registration.port, orm, type as RecordType) }
        : registration,
    ]),
  );
}

const LABELS_FIELD: FieldDescription = {
  name: "labels",
  label: "Labels",
  kind: "labels",
  filterable: true,
};

function labelPort<Port extends RecordPort>(port: Port, orm: Orm, recordType: RecordType): Port {
  const repository = recordLabelRepository(orm);
  const withValues = async (rows: readonly PortRecord[]) => {
    const byId = await repository.list(
      recordType,
      rows.map(({ id }) => id),
    );
    return (row: PortRecord): PortRecord => ({
      ...row,
      values: { ...row.values, labels: byId.get(row.id)!.map(({ id }) => id) },
    });
  };
  return {
    ...port,
    get fields() {
      return [...port.fields, LABELS_FIELD];
    },
    list: async (ctx, args) => {
      const page = await port.list(ctx, listArgs(recordType, args));
      const fill = await withValues(page.edges.map(({ node }) => node));
      return { ...page, edges: page.edges.map((edge) => ({ ...edge, node: fill(edge.node) })) };
    },
    ...(port.groups && {
      groups: (ctx: SecurityContext, args: RecordGroupArgs) =>
        port.groups!(ctx, listArgs(recordType, args)),
    }),
    ...(port.count && {
      count: (ctx: SecurityContext, args: RecordCountArgs) =>
        port.count!(ctx, listArgs(recordType, args)),
    }),
    read: async (ctx, ids, tx) => {
      const rows = await port.read(ctx, ids, tx);
      const fill = await withValues([...rows.values()]);
      return new Map([...rows].map(([id, row]) => [id, fill(row)]));
    },
  };
}

function listArgs<Args extends RecordListArgs | RecordGroupArgs>(
  recordType: RecordType,
  args: Args,
): Args {
  const conditions = args.filter?.filter(({ field }) => field === "labels") ?? [];
  if (!conditions.length) return args;
  const [anyOf, ...alsoAnyOf] = conditions.flatMap((condition) => {
    if ("in" in condition) return [condition.in as readonly string[]];
    if ("equals" in condition) return [[condition.equals as string]];
    return [];
  });
  const noneOf = conditions.flatMap((condition) =>
    "notIn" in condition ? [...condition.notIn] : [],
  );
  const none = conditions.some((condition) => "isEmpty" in condition && condition.isEmpty);
  const nonempty = conditions.some((condition) => "isEmpty" in condition && !condition.isEmpty);
  return {
    ...args,
    filter: args.filter?.filter(({ field }) => field !== "labels"),
    labels: {
      recordType,
      ...(none && { none: true }),
      ...(conditions.some((condition) => "notIn" in condition) && { noneOf }),
      ...(nonempty && !none && !anyOf && { mustHaveLabels: true as const }),
      anyOf: none && nonempty ? [] : anyOf,
      ...(alsoAnyOf.length > 0 && { alsoAnyOf }),
    },
  };
}
