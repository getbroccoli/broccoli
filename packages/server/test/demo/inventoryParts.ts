import type { Orm } from "@getbroccoli/sdk/db";
import type { DemoPart, ResetPart } from "@getbroccoli/sdk/module";
import {
  createEventBus,
  createLogger,
  customFieldsService,
  employeesHandle,
  recordsHandle,
  transactor,
} from "@getbroccoli/api/testing";
import { inventoryModule } from "@getbroccoli/module-inventory";

/** Inventory's demo and reset, wired as the server composes them, on `orm`. */
export async function inventoryParts(orm: Orm): Promise<{ demo: DemoPart; reset: ResetPart }> {
  const registry = {};
  const logger = createLogger("silent");
  const records = recordsHandle(orm, registry, (...args) => fields.setFields(...args));
  const created = inventoryModule.create({
    orm,
    transact: transactor(orm, createEventBus(logger)),
    logger,
    records,
    employees: employeesHandle(orm),
  });
  const fields = customFieldsService(
    orm,
    [{ id: inventoryModule.id, fields: created.fields }],
    created.recordTypes,
  );
  await fields.load();
  const { demo, reset } = created.parts ?? {};
  if (!demo || !reset) throw new Error("Inventory registers no demo.");
  return { demo, reset };
}
