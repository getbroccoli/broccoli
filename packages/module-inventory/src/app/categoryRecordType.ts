import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  type RecordCondition,
  type RecordCountArgs,
  type RecordListArgs,
  type RecordOrder,
  recordStorage,
  type RecordTypeRegistration,
  storedRecordType,
} from "@getbroccoli/sdk/records";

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

/** The categories a model names. Inactive ones stay readable and stay off every picker. */
export function categoryRecordType(orm: Orm): RecordTypeRegistration {
  const built = storedRecordType(orm, {
    storage: recordStorage({
      table: inventoryCategories,
      id: inventoryCategories.id,
      columns: {
        name: inventoryCategories.name,
        active: inventoryCategories.active,
        position: inventoryCategories.position,
      },
    }),
    permissions: { object: CATEGORY, editableFields: [] },
    port: {
      label: "Category",
      labelPlural: "Categories",
      title: "name",
      fields: CATEGORY_FIELDS,
    },
    count: true,
    complete: async (records, ctx) => {
      const counts =
        records.length && ctx?.can(MANAGE_CATEGORIES)
          ? await assetRepository(orm).countByCategory(records.map(({ id }) => id))
          : undefined;
      return records.map((record) => ({
        ...record,
        values: { ...record.values, assets: counts ? (counts.get(record.id) ?? 0) : null },
      }));
    },
  });
  return {
    ...built,
    port: {
      ...built.port,
      list: (ctx, args) => built.port.list(ctx, listed(args)),
      count: (ctx, args) => built.port.count!(ctx, { ...args, filter: shownFilter(args) }),
    },
  };
}

/** Lists hide inactive categories unless the caller already filtered on active, in position order. */
function listed(args: RecordListArgs): RecordListArgs {
  return { ...args, filter: shownFilter(args), order: args.order ?? BY_POSITION };
}

function shownFilter(args: RecordCountArgs): readonly RecordCondition[] {
  const filter = args.filter ?? [];
  return filter.some((condition) => condition.field === "active") ? filter : [...filter, ACTIVE];
}
