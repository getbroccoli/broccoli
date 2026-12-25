import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { addDays, todayInLondon, type CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { assetActions } from "./assetActions";
import { createAssets } from "./assetCreate";
import {
  DEMO_MODELS,
  DEMO_SUPPORT,
  HANDED_ASSETS,
  STOCK_ASSETS,
  type DemoModel,
  type HandedAsset,
  type StockAsset,
} from "./demoCatalogue";
import { createModels } from "./modelActions";
import { ASSET_RECORD_TYPE } from "./names";

/** What the demo fill needs from Broccoli. */
interface DemoDependencies {
  records: Records;
  employees: Employees;
  logger: Logger;
}

/** Sample models and assets for the demo company, written once its people exist. */
export function inventoryDemo({ records, employees, logger }: DemoDependencies): DemoPart {
  return {
    async fill(ctx, tx, people) {
      if (people.length === 0) return;
      const counts = await fillInventory({ records, employees, logger }, ctx, tx, people);
      logger.info(counts, "Filled inventory demo data");
    },
  };
}

async function fillInventory(
  dependencies: DemoDependencies,
  ctx: SecurityContext,
  tx: Tx,
  people: readonly Employee[],
): Promise<{ modelCount: number; assetCount: number; holdingCount: number }> {
  const today = todayInLondon();
  const modelIds = await createDemoModels(dependencies, ctx, tx);
  const places = await stockPlaces(dependencies.employees, ctx, people);
  const written = await writeAssets(dependencies, ctx, tx, people, today, modelIds, places);
  await tryCategoryFields(dependencies, ctx, tx, written);
  return {
    modelCount: DEMO_MODELS.length,
    assetCount: written.length,
    holdingCount: HANDED_ASSETS.length,
  };
}

async function createDemoModels(
  { records, logger }: DemoDependencies,
  ctx: SecurityContext,
  tx: Tx,
): Promise<Map<string, string>> {
  const create = createModels(tx, records, logger);
  const ids = new Map<string, string>();
  for (const model of DEMO_MODELS) {
    ids.set(
      model.key,
      await create.run(ctx, tx, {
        name: model.name,
        manufacturer: model.manufacturer,
        category: model.category,
        supportContact: DEMO_SUPPORT,
      }),
    );
  }
  return ids;
}

/**
 * London and Manchester by name when the read can see them. During the server fill they are
 * created in this same transaction, so the checked read cannot, and Oliver's place is London
 * and Priya's is Manchester, as the demo roster lays the offices out.
 */
async function stockPlaces(
  employees: Employees,
  ctx: SecurityContext,
  people: readonly Employee[],
): Promise<Record<"London" | "Manchester", string>> {
  const oliver = people.find(
    (person) => person.email.toLowerCase() === "oliver.bennett@example.com",
  );
  const priya = people.find((person) => person.email.toLowerCase() === "priya.shah@example.com");
  if (!oliver?.locationId || !priya?.locationId) {
    throw new ApplicationError("NOT_FOUND", "Demo company has no London or Manchester.");
  }
  const named = await employees.readLocations(ctx, [oliver.locationId, priya.locationId]);
  const london = [...named.values()].find((place) => place.name === "London");
  const manchester = [...named.values()].find((place) => place.name === "Manchester");
  return {
    London: london?.id ?? oliver.locationId,
    Manchester: manchester?.id ?? priya.locationId,
  };
}

async function writeAssets(
  dependencies: DemoDependencies,
  ctx: SecurityContext,
  tx: Tx,
  people: readonly Employee[],
  today: CalendarDate,
  modelIds: ReadonlyMap<string, string>,
  places: Record<"London" | "Manchester", string>,
): Promise<{ id: string; operatingSystem: string | null }[]> {
  const byEmail = new Map(people.map((person) => [person.email.toLowerCase(), person]));
  const create = createAssets(tx, {
    records: dependencies.records,
    employees: seeingUncommittedPeople(dependencies.employees, tx),
    logger: dependencies.logger,
  });
  const written = [];
  let serial = 0;
  for (const asset of HANDED_ASSETS) {
    serial += 1;
    written.push(await writeHanded(create, ctx, tx, asset, byEmail, modelIds, today, serial));
  }
  for (const asset of STOCK_ASSETS) {
    serial += 1;
    written.push(
      await writeStock(dependencies, create, ctx, tx, asset, modelIds, places, today, serial),
    );
  }
  return written;
}

async function writeHanded(
  create: ReturnType<typeof createAssets>,
  ctx: SecurityContext,
  tx: Tx,
  asset: HandedAsset,
  byEmail: ReadonlyMap<string, Employee>,
  modelIds: ReadonlyMap<string, string>,
  today: CalendarDate,
  serial: number,
): Promise<{ id: string; operatingSystem: string | null }> {
  const model = modelOf(asset.model);
  const holder = byEmail.get(asset.email);
  if (!holder) throw new ApplicationError("NOT_FOUND", `Demo company has no ${asset.email}.`);
  const id = await create.run(ctx, tx, {
    model: modelIds.get(model.key),
    serialNumber: demoSerial(serial),
    condition: "GOOD",
    holder: holder.id,
    holderSince: addDays(today, -asset.since),
    ...(asset.returnBy !== undefined && { returnBy: addDays(today, asset.returnBy) }),
    ...priced(model, today),
  });
  return { id, operatingSystem: model.operatingSystem ?? null };
}

async function writeStock(
  dependencies: DemoDependencies,
  create: ReturnType<typeof createAssets>,
  ctx: SecurityContext,
  tx: Tx,
  asset: StockAsset,
  modelIds: ReadonlyMap<string, string>,
  places: Record<"London" | "Manchester", string>,
  today: CalendarDate,
  serial: number,
): Promise<{ id: string; operatingSystem: string | null }> {
  const model = modelOf(asset.model);
  const id = await create.run(ctx, tx, {
    model: modelIds.get(model.key),
    serialNumber: demoSerial(serial),
    condition: "GOOD",
    location: places[asset.place],
    ...priced(model, today),
  });
  if (asset.repair) {
    await assetActions(dependencies.records, dependencies.logger)["inventory.setAssetStatus"].run(
      ctx,
      tx,
      { assetId: id, status: "IN_REPAIR" },
    );
  }
  return { id, operatingSystem: model.operatingSystem ?? null };
}

/**
 * Category fields are saved after the row commits, because the field write reads it outside this
 * transaction. A demo fill is still inside it, so the read misses the asset and the fields stay
 * empty rather than the fill growing a private save path.
 */
async function tryCategoryFields(
  { records, logger }: DemoDependencies,
  ctx: SecurityContext,
  tx: Tx,
  written: readonly { id: string; operatingSystem: string | null }[],
): Promise<void> {
  for (const asset of written) {
    if (!asset.operatingSystem) continue;
    try {
      await records.setFields(ctx, tx, ASSET_RECORD_TYPE, asset.id, {
        "inventory.operatingSystem": asset.operatingSystem,
      });
    } catch (error) {
      if (!(error instanceof ApplicationError) || error.code !== "NOT_FOUND") throw error;
      logger.info({ code: error.code }, "Demo assets left without category fields");
      return;
    }
  }
}

/**
 * The checked employee read cannot see people inserted in this same fill transaction. For the
 * system only, a miss falls back to the trusted read in that transaction. Anyone else is unchanged,
 * and a person neither read finds still fails the hand-out.
 */
function seeingUncommittedPeople(employees: Employees, tx: Tx): Employees {
  return {
    ...employees,
    read: async (ctx, ids) => {
      const found = await employees.read(ctx, ids);
      if (!ctx.isSystem) return found;
      const missing = [...new Set(ids.filter((id) => !found.has(id)))];
      if (missing.length === 0) return found;
      const trusted = await employees.trusted(tx).read(missing);
      return new Map([...found, ...trusted]);
    },
  };
}

function modelOf(key: string): DemoModel {
  const model = DEMO_MODELS.find((candidate) => candidate.key === key);
  if (!model) throw new ApplicationError("NOT_FOUND", "Demo catalogue names no such model.");
  return model;
}

function priced(
  model: DemoModel,
  today: CalendarDate,
): { purchaseDate?: CalendarDate; purchasePrice?: { minor: string; currency: "GBP" } } {
  if (!model.price || model.purchasedDaysAgo === undefined) return {};
  return {
    purchaseDate: addDays(today, -model.purchasedDaysAgo),
    purchasePrice: { minor: model.price, currency: "GBP" },
  };
}

function demoSerial(serial: number): string {
  return `DEMO-${String(serial).padStart(4, "0")}`;
}
