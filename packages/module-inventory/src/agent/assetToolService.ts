import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import type { Connection } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { PortRecord, RecordPort, Records, RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ASSET_CUSTOM_FIELDS,
  ASSET_RECORD_TYPE,
  CATEGORY_RECORD_TYPE,
  MODEL_RECORD_TYPE,
} from "../app";
import { importedTag } from "../domain";

/** What the person's agent may read about assets, under the same rights as the asset list. */
export interface AssetAgentToolService {
  /** The assets the signed-in person holds. */
  listMyAssets: (ctx: SecurityContext) => Promise<AssetAgentAnswer>;
  /** Assets matching a tag, serial number or model name that the person may see. */
  findAssets: (
    ctx: SecurityContext,
    query: { query: string; first?: number },
  ) => Promise<AssetAgentAnswer>;
}

/** A page of assets the caller may read, or why there are none. */
export interface AssetAgentAnswer {
  assets: AssetAgentAsset[];
  hasMore: boolean;
  reason: string | null;
}

/** One asset as a person's agent reads it. Purchase price is never here. */
export interface AssetAgentAsset {
  id: string;
  tag: string;
  title: string;
  model: { id: string; name: string };
  category: { id: string; name: string };
  status: string;
  condition: string | null;
  serialNumber: string | null;
  holder: { id: string; name: string } | null;
  holderSince: string | null;
  returnBy: string | null;
  /** Whom a reserved asset is kept for, and the day it becomes theirs. */
  reservedFor: { id: string; name: string } | null;
  reservedFrom: string | null;
  location: { id: string; name: string } | null;
  supportContact: string | null;
  supportInstructions: string | null;
  /** Category fields the asset shows, by label. A choice keeps its stored option id. */
  fields: Record<string, unknown>;
}

interface AssetToolDependencies {
  records: Records;
  employees: Employees;
  assets: Pick<RecordPort, "list">;
}

interface CatalogueNames {
  models: Map<string, string>;
  categories: Map<string, string>;
  people: Map<string, string>;
  places: Map<string, string>;
}

const OWN_PAGE = 100;
const FIND_PAGE = 20;

/** The agent's asset tools, listing through the asset port and reading formulas through records. */
export function createAssetAgentToolService(
  dependencies: AssetToolDependencies,
): AssetAgentToolService {
  return {
    listMyAssets: (ctx) => listMyAssets(dependencies, ctx),
    findAssets: (ctx, query) => findAssets(dependencies, ctx, query),
  };
}

async function listMyAssets(
  dependencies: AssetToolDependencies,
  ctx: SecurityContext,
): Promise<AssetAgentAnswer> {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) return { assets: [], hasMore: false, reason: NO_EMPLOYEE };
  // The My assets "is me" filter, after the port has turned it into this holder's id.
  const page = await dependencies.assets.list(ctx, {
    filter: [{ field: "holder", in: [employeeId] }],
    order: { field: "tag", direction: "ASC" },
    first: OWN_PAGE,
  });
  return answered(dependencies, ctx, page, null);
}

async function findAssets(
  dependencies: AssetToolDependencies,
  ctx: SecurityContext,
  { query, first }: { query: string; first?: number },
): Promise<AssetAgentAnswer> {
  const find = (by: Parameters<RecordPort["list"]>[1]) =>
    dependencies.assets.list(ctx, {
      ...by,
      order: { field: "tag", direction: "ASC" },
      first: first ?? FIND_PAGE,
    });
  const tag = importedTag(query);
  const isShortNumber = tag !== query;
  // "42" is 00042 said short or a whole tag; failing both, part of a serial number or model name.
  let page = await find(
    isShortNumber ? { filter: [{ field: "tag", in: [tag, query] }] } : { search: query },
  );
  if (isShortNumber && page.edges.length === 0) page = await find({ search: query });
  const reason = page.edges.length === 0 ? `No asset you can see matches "${query}".` : null;
  return answered(dependencies, ctx, page, reason);
}

async function answered(
  { records, employees }: AssetToolDependencies,
  ctx: SecurityContext,
  page: Connection<PortRecord>,
  reason: string | null,
): Promise<AssetAgentAnswer> {
  const ids = page.edges.map(({ node }) => node.id);
  const found = await records.read(ctx, ASSET_RECORD_TYPE, ids);
  const rows = ids.flatMap((id) => {
    const row = found.get(id);
    return row ? [row] : [];
  });
  const names = await catalogueNames(records, employees, ctx, rows);
  return {
    assets: rows.map((row) => toAsset(row, names)),
    hasMore: page.pageInfo.hasNextPage,
    reason,
  };
}

async function catalogueNames(
  records: Records,
  employees: Employees,
  ctx: SecurityContext,
  rows: readonly PortRecord[],
): Promise<CatalogueNames> {
  const [models, categories, people, places] = await Promise.all([
    named(records, ctx, MODEL_RECORD_TYPE, unique(rows.map((row) => text(row.values.model)))),
    named(records, ctx, CATEGORY_RECORD_TYPE, unique(rows.map((row) => text(row.values.category)))),
    personNames(
      employees,
      ctx,
      unique(rows.flatMap(({ values }) => [text(values.holder), text(values.reservedFor)])),
    ),
    placeNames(employees, ctx, unique(rows.map((row) => text(row.values.location)))),
  ]);
  return { models, categories, people, places };
}

async function personNames(
  employees: Employees,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const found = await employees.read(ctx, ids);
  return new Map(
    [...found.values()].map((person) => [person.id, `${person.firstName} ${person.lastName}`]),
  );
}

async function placeNames(
  employees: Employees,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const found = await employees.readLocations(ctx, ids);
  return new Map([...found.values()].map((place) => [place.id, place.name]));
}

async function named(
  records: Records,
  ctx: SecurityContext,
  recordType: RecordType,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const rows = await records.read(ctx, recordType, ids);
  return new Map(
    [...rows].flatMap(([id, row]) => {
      const name = text(row.values.name);
      return name ? [[id, name] as const] : [];
    }),
  );
}

function toAsset(row: PortRecord, names: CatalogueNames): AssetAgentAsset {
  const { values } = row;
  return {
    id: row.id,
    tag: text(values.tag) ?? "",
    title: row.title,
    model: requiredLink(text(values.model), names.models),
    category: requiredLink(text(values.category), names.categories),
    status: text(values.status) ?? "",
    condition: text(values.condition),
    serialNumber: text(values.serialNumber),
    holder: optionalLink(text(values.holder), names.people),
    holderSince: text(values.holderSince),
    returnBy: text(values.returnBy),
    reservedFor: optionalLink(text(values.reservedFor), names.people),
    reservedFrom: text(values.reservedFrom),
    location: optionalLink(text(values.location), names.places),
    supportContact: text(values.supportContact),
    supportInstructions: text(values.supportInstructions),
    fields: shownFields(values),
  };
}

function shownFields(values: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const field of ASSET_CUSTOM_FIELDS) {
    if (!isFieldShown(field, values)) continue;
    fields[field.label] = values[field.id] ?? null;
  }
  return fields;
}

function requiredLink(id: string | null, names: Map<string, string>): { id: string; name: string } {
  return { id: id ?? "", name: (id && names.get(id)) || "" };
}

function optionalLink(
  id: string | null,
  names: Map<string, string>,
): { id: string; name: string } | null {
  const name = id ? names.get(id) : undefined;
  return id && name ? { id, name } : null;
}

function unique(ids: readonly (string | null)[]): string[] {
  return [...new Set(ids.filter((id): id is string => id !== null))];
}

/** A stored string, or null when the value is missing or blank. */
function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
