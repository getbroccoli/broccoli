import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, type Orm } from "@getbroccoli/sdk/db";
import {
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import { inventoryCategories } from "../db";
import { CATEGORY } from "./names";

const CATEGORY_FIELDS: FieldDescription[] = [
  { name: "name", label: "Category", kind: "text", searchable: true },
];

type Category = typeof inventoryCategories.$inferSelect;

/** The seeded categories, read-only: a model names one, its assets show the fields it brings. */
export function categoryRecordType(orm: Orm): RecordTypeRegistration {
  const storage = recordStorage({
    table: inventoryCategories,
    id: inventoryCategories.id,
    columns: { name: inventoryCategories.name },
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
      list: (ctx, args) => listRecords<typeof inventoryCategories>(ctx, args, source),
      count: (ctx, args) => countRecords<typeof inventoryCategories>(ctx, args, source),
      read: async (ctx, ids) =>
        isInRecordScope(await ctx.recordScope(CATEGORY, "read"), "public")
          ? new Map((await find(ids)).map((record) => [record.id, record]))
          : new Map(),
    },
  };
}

function categoryRecord({ id, name }: Category): PortRecord {
  return { id, title: name, values: { name } };
}
