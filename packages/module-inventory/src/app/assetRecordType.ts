import { parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import { moneyJson } from "@getbroccoli/sdk/money";
import {
  countRecordGroups,
  countRecords,
  listRecords,
  type PortRecord,
  type RecordCondition,
  recordCustomFields,
  type RecordListSource,
  type RecordPort,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { inRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  type Asset,
  assetRepository,
  holdingRepository,
  inventoryAssets,
  inventoryModels,
} from "../db";
import { assetSubject, readsEveryAsset } from "./access";
import { ADD_ASSET_PARAMS } from "./assetActions";
import { ASSET_FIELDS, EDITABLE_ASSET_FIELDS, PURCHASE_PRICE } from "./assetFields";
import { ASSET } from "./names";
import { refuseInvalidValue } from "./refuseInvalidValue";

export function assetRecordType(orm: Orm, employees: Employees): RecordTypeRegistration {
  const assets = assetRepository(orm);
  const source: RecordListSource<typeof inventoryAssets> = {
    db: orm,
    storage: ASSET_STORAGE,
    title: inventoryAssets.title,
    titleField: "title",
    scope: { object: ASSET, subject: inventoryAssets.holderId },
    fields: ASSET_FIELDS,
    customFields: inventoryAssets.fields,
    toRecord: assetRecord,
  };
  /** The list source with each holder's leaving day the caller may read, filled and filterable. */
  const sourceFor = async (
    ctx: SecurityContext,
  ): Promise<RecordListSource<typeof inventoryAssets>> => {
    const leavingDays = await employees.readLeavingDates(ctx, await assets.holderIds());
    const reports = new Set(await reportHolderIds(ctx));
    return {
      ...source,
      storage: {
        ...ASSET_STORAGE,
        expressions: {
          ...ASSET_STORAGE.expressions,
          leavingOn: leavingOnSql(leavingDays),
          heldByYourReport: heldByYourReportSql([...reports]),
        },
      },
      toRecord: (asset) =>
        withHeldByYourReport(withLeavingDay(assetRecord(asset), leavingDays), reports),
    };
  };
  const port: RecordPort = {
    label: "Asset",
    labelPlural: "Assets",
    title: "title",
    fields: ASSET_FIELDS,
    storage: ASSET_STORAGE,
    list: async (ctx, args) => {
      const page = await listRecords(ctx, await withoutStock(ctx, args), await sourceFor(ctx));
      const shown = await readableTo(ctx);
      return { ...page, edges: page.edges.map((edge) => ({ ...edge, node: shown(edge.node) })) };
    },
    count: async (ctx, args) =>
      countRecords(ctx, await withoutStock(ctx, args), await sourceFor(ctx)),
    groups: async (ctx, args) =>
      countRecordGroups(ctx, await withoutStock(ctx, args), await sourceFor(ctx)),
    read: async (ctx, ids) => {
      const scope = await ctx.recordScope(ASSET, "read");
      if (scope === "none") return new Map();
      const readable =
        scope === "all"
          ? undefined
          : inRecordScope(
              scope.filter((subject) => subject !== "public"),
              inventoryAssets.holderId,
            );
      const shown = await readableTo(ctx);
      const found = await assets.findByIds(assetIds(ids), readable);
      const leavingDays = await employees.readLeavingDates(
        ctx,
        found.flatMap(({ holderId }) => holderId ?? []),
      );
      const reports = new Set(await reportHolderIds(ctx));
      return new Map(
        found.map((asset) => [
          asset.id,
          shown(withHeldByYourReport(withLeavingDay(assetRecord(asset), leavingDays), reports)),
        ]),
      );
    },
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map(
        (await assets.findByIds(assetIds(ids))).map((asset) => [asset.id, assetRecord(asset)]),
      ),
    subjectsOf: async (ids, tx) =>
      new Map(
        (await assetRepository(tx ?? orm).findByIds(assetIds(ids))).map(({ id, holderId }) => [
          id,
          assetSubject(holderId),
        ]),
      ),
    permissions: { object: ASSET, editableFields: EDITABLE_ASSET_FIELDS },
    hiddenFields: async (ctx, ids) => {
      const hidden = await hiddenFrom(ctx);
      return new Map(hidden.length === 0 ? [] : ids.map((id) => [id, new Set(hidden)]));
    },
    fieldSaved: async (_ctx, tx, { recordId, field, newValue }) => {
      if (field === "model") await assetRepository(tx).retitle({ id: recordId });
      if (field === "serialNumber") {
        refuseInvalidValue(ADD_ASSET_PARAMS.shape.serialNumber, field, newValue);
      }
      if (field === PURCHASE_PRICE) {
        refuseInvalidValue(ADD_ASSET_PARAMS.shape.purchasePrice, field, newValue);
      }
    },
    customFields: recordCustomFields({
      port,
      id: inventoryAssets.id,
      column: inventoryAssets.fields,
    }),
    attachments: true,
    attachmentsReadableSince: (ctx, ids) => filesReadableSince(orm, ctx, ids),
    labels: true,
    port,
  };
}

const ASSET_STORAGE = recordStorage({
  table: inventoryAssets,
  id: inventoryAssets.id,
  columns: {
    title: inventoryAssets.title,
    tag: inventoryAssets.tag,
    model: inventoryAssets.modelId,
    serialNumber: inventoryAssets.serialNumber,
    status: inventoryAssets.status,
    condition: inventoryAssets.condition,
    holder: inventoryAssets.holderId,
    holderSince: inventoryAssets.holderSince,
    returnBy: inventoryAssets.returnBy,
    reservedFor: inventoryAssets.reservedForId,
    reservedFrom: inventoryAssets.reservedFrom,
    location: inventoryAssets.locationId,
    purchaseDate: inventoryAssets.purchaseDate,
    warrantyUntil: inventoryAssets.warrantyUntil,
    notes: inventoryAssets.notes,
  },
  money: {
    [PURCHASE_PRICE]: {
      minor: inventoryAssets.purchasePriceMinor,
      currency: inventoryAssets.purchasePriceCurrency,
    },
  },
  expressions: {
    category: sql`(select ${inventoryModels.categoryId} from ${inventoryModels} where ${inventoryModels.id} = ${inventoryAssets.modelId})`,
  },
});

/** The list's arguments for the caller: a reader short of "all" reads only held assets, never the stock. */
async function withoutStock<Args extends { filter?: readonly RecordCondition[] }>(
  ctx: SecurityContext,
  args: Args,
): Promise<Args> {
  if (await readsEveryAsset(ctx)) return args;
  return { ...args, filter: [...(args.filter ?? []), HELD] };
}

const HELD: RecordCondition = { field: "holder", isEmpty: false };

/**
 * The caller's reports, for My team: asset read subjects other than themself and public.
 * Whoever reads every asset gets none, so the field is false on every row.
 */
async function reportHolderIds(ctx: SecurityContext): Promise<readonly string[]> {
  const scope = await ctx.recordScope(ASSET, "read");
  if (scope === "all" || scope === "none") return [];
  const self = ctx.user?.employeeId ?? null;
  return scope.filter((subject) => subject !== self && subject !== "public");
}

/** The fields whose history the caller may not read: what a row hides, and who held it or was to earlier. */
async function hiddenFrom(ctx: SecurityContext): Promise<readonly string[]> {
  const unreadable = await unreadableFields(ctx);
  // History names every file ever added, and a holder sees only their own time's.
  return (await readsEveryAsset(ctx))
    ? unreadable
    : [...unreadable, "holder", "reservedFor", "attachments"];
}

/**
 * Whoever reads an asset because they or a report hold it sees the files added since it was handed
 * out, by the moment that was recorded: the From day can be set back into an earlier holder's time.
 */
async function filesReadableSince(
  orm: Orm,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Date>> {
  if (await readsEveryAsset(ctx)) return new Map();
  const opened = await holdingRepository(orm).openedAt(ids);
  // An asset taken back since the read was checked shows none.
  return new Map(ids.map((id) => [id, opened.get(id) ?? new Date()]));
}

/**
 * Only whoever may update every asset reads its purchase price, and only whoever reads every asset
 * reads its notes: they may say things about the holder.
 */
async function unreadableFields(ctx: SecurityContext): Promise<readonly string[]> {
  return [
    ...((await ctx.recordScope(ASSET, "update")) === "all" ? [] : [PURCHASE_PRICE]),
    ...((await readsEveryAsset(ctx)) ? [] : ["notes"]),
  ];
}

/** Leaves out of a record the values the caller may not read. */
async function readableTo(ctx: SecurityContext): Promise<(record: PortRecord) => PortRecord> {
  const unreadable = new Set(await unreadableFields(ctx));
  return (record) => ({
    ...record,
    values: Object.fromEntries(
      Object.entries(record.values).filter(([field]) => !unreadable.has(field)),
    ),
  });
}

function assetRecord(asset: Asset): PortRecord {
  return {
    id: asset.id,
    title: asset.title,
    values: {
      title: asset.title,
      tag: asset.tag,
      model: asset.modelId,
      serialNumber: asset.serialNumber,
      status: asset.status,
      condition: asset.condition,
      holder: asset.holderId,
      holderSince: asset.holderSince,
      returnBy: asset.returnBy,
      reservedFor: asset.reservedForId,
      reservedFrom: asset.reservedFrom,
      location: asset.locationId,
      purchaseDate: asset.purchaseDate,
      [PURCHASE_PRICE]:
        asset.purchasePriceMinor === null
          ? null
          : moneyJson({ minor: asset.purchasePriceMinor, currency: asset.purchasePriceCurrency! }),
      warrantyUntil: asset.warrantyUntil,
      notes: asset.notes,
    },
  };
}

/** Each asset's holder's leaving day from `leavingDays`, as SQL a filter, the order and a cursor compare. */
function leavingOnSql(leavingDays: ReadonlyMap<string, CalendarDate>) {
  if (leavingDays.size === 0) return sql`null::date`;
  // One array parameter per side, not one per holder: a query binds at most 65,535 parameters.
  return sql`(select l.day from unnest(${sql.param([...leavingDays.keys()])}::uuid[], ${sql.param([...leavingDays.values()])}::date[]) as l(id, day) where l.id = ${inventoryAssets.holderId})`;
}

/** True when `reports` holds the asset's holder, as SQL a filter compares. */
function heldByYourReportSql(reports: readonly string[]) {
  if (reports.length === 0) return sql`false`;
  return sql`${inventoryAssets.holderId} = any(${sql.param([...reports])}::uuid[])`;
}

function withHeldByYourReport(record: PortRecord, reports: ReadonlySet<string>): PortRecord {
  const holder = record.values.holder;
  return {
    ...record,
    values: {
      ...record.values,
      heldByYourReport: typeof holder === "string" && reports.has(holder),
    },
  };
}

function withLeavingDay(
  record: PortRecord,
  leavingDays: ReadonlyMap<string, CalendarDate>,
): PortRecord {
  const holder = record.values.holder as string | null;
  return {
    ...record,
    values: { ...record.values, leavingOn: (holder && leavingDays.get(holder)) ?? null },
  };
}

function assetIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
