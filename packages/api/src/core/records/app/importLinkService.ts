import type { Connection } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldDescription,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  currencyColumnOf,
  importCellTexts,
  IMPORTABLE_KINDS,
  newRecordFields,
  registrationOf,
  type ImportColumns,
  type ImportField,
  type ImportMatches,
} from "../domain";
import { portGranted, takesImports } from "./recordPortService";

/**
 * The fields an import fills, and the records and people its link and person cells name: a
 * linked record by its title, a person by work email, each as the caller may read them.
 */
export interface ImportLinkService {
  /**
   * The port's fields a cell can fill: those the type creates records with or its custom fields.
   * A link that creates missing records does so only for a caller who may read and create them,
   * and adds the linked type's fields it declares. The title field needs a value, as every record
   * shows one. A money field is followed by the column that names its currency.
   */
  importFields(
    ctx: SecurityContext,
    registration: RecordTypeRegistration,
    customIds: readonly string[],
  ): Promise<ImportField[]>;
  /**
   * The ids each link and person cell's text names, by field. A title that differs only in letter
   * case is the same one, unless another record has the cell's exact title.
   */
  match(
    ctx: SecurityContext,
    rows: readonly (readonly string[])[],
    columns: ImportColumns,
    fields: readonly ImportField[],
  ): Promise<ImportMatches>;
}

export interface ImportLinkDependencies {
  registry: RecordTypeRegistry;
  employees: Pick<Employees, "list">;
}

export function createImportLinkService({
  registry,
  employees,
}: ImportLinkDependencies): ImportLinkService {
  return {
    async importFields(ctx, registration, customIds) {
      const port = registration.port!;
      const create = registration.create!;
      const filled = new Set([...create.fields, ...customIds]);
      const fields: ImportField[] = [];
      for (const field of port.fields) {
        if (!IMPORTABLE_KINDS.has(field.kind) || !filled.has(field.name)) continue;
        const named = field.name === port.title ? { ...field, required: true } : field;
        const extras = create.createsMissing?.[field.name];
        const linked = extras && (await creatableLink(ctx, field));
        if (!linked) {
          fields.push(named);
          continue;
        }
        fields.push(
          { ...named, createsMissing: true },
          ...newRecordFields(field, {
            fields: linked.port!.fields,
            creates: linked.create!.fields,
            extras,
          }),
        );
      }
      return fields.flatMap((field) =>
        field.kind === "money" ? [field, currencyColumnOf(field)] : [field],
      );
    },
    async match(ctx, rows, columns, fields) {
      const matches: Record<string, Map<string, string[]>> = {};
      // shortcut: one search per distinct text; batch them if large files with many names are slow.
      for (const { field, texts } of importCellTexts(rows, columns, fields)) {
        const idsOf = await matcher(ctx, field);
        const found = new Map<string, string[]>();
        for (const text of texts) found.set(text, idsOf ? await idsOf(text) : []);
        matches[field.name] = found;
      }
      return matches;
    },
  };

  /** The type `field` links to, when the caller may read and create the records an import adds. */
  async function creatableLink(ctx: SecurityContext, field: FieldDescription) {
    if (field.to === undefined) return undefined;
    const recordType = field.to as RecordType;
    const linked = registrationOf(registry, recordType);
    if (!linked || !takesImports(linked)) return undefined;
    const granted = async (action: "read" | "create") =>
      portGranted(ctx, recordType, linked, action);
    return (await granted("read")) && (await granted("create")) ? linked : undefined;
  }

  /** How to find the ids a cell of `field` names, or none when the caller may not read them. */
  async function matcher(ctx: SecurityContext, field: FieldDescription) {
    if (field.kind === "person") {
      if ((await ctx.recordScope("employee", "read")) === "none") return undefined;
      return (email: string) =>
        matchingIds(
          (after) => employees.list(ctx, { search: email, first: PAGE, after }),
          (employee) => employee.email === email,
        );
    }
    const to = field.to as RecordType | undefined;
    const registration = to === undefined ? undefined : registrationOf(registry, to);
    const port = registration?.port;
    if (!port || !(await portGranted(ctx, to!, registration, "read"))) return undefined;
    return async (title: string) => {
      const page = (after: string | null) =>
        port.list(ctx, { titleContains: title, first: PAGE, after });
      const exact = await matchingIds(page, (record) => record.title === title);
      if (exact.length > 0) return exact;
      const wanted = title.toLowerCase();
      return matchingIds(page, (record) => record.title.toLowerCase() === wanted);
    };
  }
}

/** Enough matches per page that a name rarely needs a second one. */
const PAGE = 100;

/** The ids of the listed items `isMatch` accepts, reading pages until two match or none remain. */
async function matchingIds<T extends { id: string }>(
  page: (after: string | null) => Promise<Connection<T>>,
  isMatch: (item: T) => boolean,
): Promise<string[]> {
  const ids: string[] = [];
  let after: string | null = null;
  do {
    const { edges, pageInfo } = await page(after);
    ids.push(...edges.filter(({ node }) => isMatch(node)).map(({ node }) => node.id));
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after !== null && ids.length < 2);
  return ids;
}
