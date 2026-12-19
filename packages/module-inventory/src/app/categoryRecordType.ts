import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, type Orm } from "@getbroccoli/sdk/db";
import {
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordCondition,
  type RecordCountArgs,
  type RecordListArgs,
  type RecordListSource,
  type RecordOrder,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository, inventoryCategories } from "../db";
import { CATEGORY, MANAGE_CATEGORIES } from "./names";

const CATEGORY_FIELDS: FieldDescription[] = [
  { name: "name", label: "Category", kind: "text", searchable: true },
  { name: "active", label: "Active", kind: "boolean", filterable: true },
  { name: "position", label: "Position", kind: "number", sortable: true },
  { name: "assets", label: "Assets", kind: "number" },
];

const ACTIVE: RecordCondition = { field: "active", equals: true };
const BY_POSITION: RecordOrder = { field: "position", direction: "ASC" };

type Category = typeof inventoryCategories.$inferSelect;

/** The categories a model names. Inactive ones stay readable and stay off every picker. */
export function categoryRecordType(orm: Orm): RecordTypeRegistration {
  const storage = recordStorage({
    table: inventoryCategories,
    id: inventoryCategories.id,
    columns: {
      name: inventoryCategories.name,
      active: inventoryCategories.active,
      position: inventoryCategories.position,
    },
  });
  const source: RecordListSource<typeof inventoryCategories> = {
    db: orm,
    storage,
    title: inventoryCategories.name,
    titleField: "name",
    scope: { object: CATEGORY },
    fields: CATEGORY_FIELDS,
    toRecord: categoryRecord,
  };
  const find = async (ids: readonly string[]) =>
    (
      await orm
        .select()
        .from(inventoryCategories)
        .where(
          anyOf(
            inventoryCategories.id,
            ids.flatMap((id) => parseUuid(id) ?? []),
          ),
        )
    ).map(categoryRecord);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) => new Map((await find(ids)).map((record) => [record.id, record])),
    subjectsOf: async (ids) => new Map((await find(ids)).map(({ id }) => [id, "public"])),
    permissions: { object: CATEGORY, editableFields: [] },
    port: {
      label: "Category",
      labelPlural: "Categories",
      title: "name",
      fields: CATEGORY_FIELDS,
      storage,
      list: async (ctx, args) => {
        const page = await listRecords<typeof inventoryCategories>(ctx, listed(args), source);
        const nodes = await withAssetCounts(
          ctx,
          orm,
          page.edges.map(({ node }) => node),
        );
        return {
          ...page,
          edges: page.edges.map((edge, index) => ({ ...edge, node: nodes[index]! })),
        };
      },
      count: (ctx, args) =>
        countRecords<typeof inventoryCategories>(
          ctx,
          { ...args, filter: shownFilter(args) },
          source,
        ),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(CATEGORY, "read"), "public")) return new Map();
        const records = await withAssetCounts(ctx, orm, await find(ids));
        return new Map(records.map((record) => [record.id, record]));
      },
    },
  };
}

/** Lists hide inactive categories unless the caller already filtered on active, in position order. */
function listed(args: RecordListArgs): RecordListArgs {
  return { ...args, filter: shownFilter(args), order: args.order ?? BY_POSITION };
}

function shownFilter(args: RecordCountArgs): readonly RecordCondition[] {
  const filter = args.filter ?? [];
  if (filter.some((condition) => condition.field === "active")) return filter;
  return [...filter, ACTIVE];
}

/** How many assets each category holds, for someone who manages categories; hidden from everyone else. */
async function withAssetCounts(ctx: SecurityContext, orm: Orm, records: PortRecord[]) {
  if (!ctx.can(MANAGE_CATEGORIES) || records.length === 0) return records;
  const counts = await assetRepository(orm).countByCategory(records.map(({ id }) => id));
  return records.map((record) => ({
    ...record,
    values: { ...record.values, assets: counts.get(record.id) ?? 0 },
  }));
}

function categoryRecord({ id, name, active, position }: Category): PortRecord {
  return { id, title: name, values: { name, active, position, assets: null } };
}
