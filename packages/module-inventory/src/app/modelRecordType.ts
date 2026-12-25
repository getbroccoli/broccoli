import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  recordStorage,
  type RecordTypeRegistration,
  storedRecordType,
} from "@getbroccoli/sdk/records";

import { assetRepository, inventoryModels } from "../db";
import { refuseInactiveCategory } from "./activeCategory";
import { ADD_MODEL_PARAMS } from "./modelActions";
import { refuseTakenModelName } from "./modelNames";
import { ASSET, CATEGORY_RECORD_TYPE, MODEL } from "./names";
import { refuseInvalidValue } from "./refuseInvalidValue";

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
  return {
    ...storedRecordType(orm, {
      storage,
      permissions: {
        object: MODEL,
        editableFields: [
          "name",
          "manufacturer",
          "category",
          "supportContact",
          "supportInstructions",
        ],
      },
      port: { label: "Model", labelPlural: "Models", title: "name", fields: MODEL_FIELDS },
      count: true,
      complete: async (records, ctx) => {
        const counts =
          records.length && ctx && (await ctx.recordScope(ASSET, "read")) === "all"
            ? await assetRepository(orm).countByModel(records.map(({ id }) => id))
            : undefined;
        return records.map((record) => ({
          ...record,
          values: { ...record.values, assets: counts ? (counts.get(record.id) ?? 0) : null },
        }));
      },
    }),
    // A model's name titles its assets.
    fieldSaved: async (_ctx, tx, { recordId, field, newValue }) => {
      if (field === "name" || field === "manufacturer" || field === "supportContact") {
        refuseInvalidValue(ADD_MODEL_PARAMS.shape[field], field, newValue);
      }
      if (field === "name" && typeof newValue === "string") {
        await refuseTakenModelName(tx, newValue, recordId);
        await assetRepository(tx).retitle({ modelId: recordId });
      }
      if (field === "category" && typeof newValue === "string") {
        await refuseInactiveCategory(tx, newValue);
      }
    },
    attachments: true,
  };
}
