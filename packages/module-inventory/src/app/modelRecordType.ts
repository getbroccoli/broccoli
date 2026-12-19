import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository, inventoryModels, type Model, modelRepository } from "../db";
import { refuseInactiveCategory } from "./activeCategory";
import { ASSET, CATEGORY_RECORD_TYPE, MODEL } from "./names";

export const MODEL_FIELDS: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text", required: true, searchable: true, sortable: true },
  { name: "manufacturer", label: "Manufacturer", kind: "text", searchable: true, sortable: true },
  {
    name: "category",
    label: "Category",
    kind: "link",
    to: CATEGORY_RECORD_TYPE,
    required: true,
    filterable: true,
  },
  { name: "supportContact", label: "Support contact", kind: "text" },
  { name: "supportInstructions", label: "Support instructions", kind: "markdown" },
  { name: "assets", label: "Assets", kind: "number" },
];

export function modelRecordType(orm: Orm): RecordTypeRegistration {
  const models = modelRepository(orm);
  const storage = recordStorage({
    table: inventoryModels,
    id: inventoryModels.id,
    columns: {
      name: inventoryModels.name,
      manufacturer: inventoryModels.manufacturer,
      category: inventoryModels.categoryId,
      supportContact: inventoryModels.supportContact,
      supportInstructions: inventoryModels.supportInstructions,
    },
  });
  const source: RecordListSource<typeof inventoryModels> = {
    db: orm,
    storage,
    title: inventoryModels.name,
    titleField: "name",
    scope: { object: MODEL },
    fields: MODEL_FIELDS,
    toRecord: modelRecord,
  };
  // One query for every listed model's asset count, given only to whoever reads every asset.
  const withCounts = async (ctx: SecurityContext, records: PortRecord[]) => {
    if ((await ctx.recordScope(ASSET, "read")) !== "all" || records.length === 0) return records;
    const counts = await assetRepository(orm).countByModel(records.map(({ id }) => id));
    return records.map((record) => ({
      ...record,
      values: { ...record.values, assets: counts.get(record.id) ?? 0 },
    }));
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map(
        (await models.findByIds(modelIds(ids))).map((model) => [model.id, modelRecord(model)]),
      ),
    subjectsOf: async (ids) =>
      new Map((await models.findByIds(modelIds(ids))).map(({ id }) => [id, "public"])),
    permissions: {
      object: MODEL,
      editableFields: ["name", "manufacturer", "category", "supportContact", "supportInstructions"],
    },
    // A model's name titles its assets.
    fieldSaved: async (_ctx, tx, { recordId, field, newValue }) => {
      if (field === "name") await assetRepository(tx).retitle({ modelId: recordId });
      if (field === "category" && typeof newValue === "string") {
        await refuseInactiveCategory(tx, newValue);
      }
    },
    attachments: true,
    port: {
      label: "Model",
      labelPlural: "Models",
      title: "name",
      fields: MODEL_FIELDS,
      storage,
      list: async (ctx, args) => {
        const page = await listRecords<typeof inventoryModels>(ctx, args, source);
        const nodes = await withCounts(
          ctx,
          page.edges.map(({ node }) => node),
        );
        return { ...page, edges: page.edges.map((edge, i) => ({ ...edge, node: nodes[i]! })) };
      },
      count: (ctx, args) => countRecords<typeof inventoryModels>(ctx, args, source),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(MODEL, "read"), "public")) return new Map();
        const records = await withCounts(
          ctx,
          (await models.findByIds(modelIds(ids))).map(modelRecord),
        );
        return new Map(records.map((record) => [record.id, record]));
      },
    },
  };
}

function modelRecord(model: Model): PortRecord {
  return {
    id: model.id,
    title: model.name,
    values: {
      name: model.name,
      manufacturer: model.manufacturer,
      category: model.categoryId,
      supportContact: model.supportContact,
      supportInstructions: model.supportInstructions,
      assets: null,
    },
  };
}

function modelIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
