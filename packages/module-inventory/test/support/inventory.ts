import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  checkAppPages,
  checkRecordPorts,
  createAppPageService,
  createEventBus,
  createLogger,
  createRecordPortService,
  customFieldsService,
  locationRecordType,
  recordExportDependencies,
  recordsHandle,
  signedIn,
  transactor,
  withFormulaFields,
  withLabels,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { inventoryModule } from "../../src";
import { CATEGORY } from "../../src/domain";

const OTHER = CATEGORY.OTHER;

/**
 * Inventory as the server wires it on `orm`: its record types with formula, label and custom fields,
 * its pages and actions, and a records handle that saves custom fields.
 */
export async function inventory(orm: Orm, seed: TestSeed) {
  const registry: RecordTypeRegistry = {};
  const logger = createLogger("silent");
  const records = recordsHandle(orm, registry, (...args) => customFields.setFields(...args));
  const module = inventoryModule.create({ orm, logger, records });
  const customFields = customFieldsService(
    orm,
    [{ id: inventoryModule.id, fields: module.fields }],
    module.recordTypes,
  );
  await customFields.load();
  Object.assign(
    registry,
    customFields.addTo(
      withLabels(
        withFormulaFields({ ...module.recordTypes, location: locationRecordType(orm) }),
        orm,
      ),
    ),
  );
  const ports = createRecordPortService(registry, recordExportDependencies(orm, registry));
  const actions = module.pageActions;
  const modules = [{ id: inventoryModule.id, dependsOn: inventoryModule.dependsOn, ...module }];
  checkRecordPorts(modules, { location: locationRecordType(orm) });
  const pages = checkAppPages(modules);
  const service = createAppPageService({
    pages,
    actions,
    records: ports,
    transact: transactor(orm, createEventBus(logger)),
    logger,
  });
  const grants = (profile: "EMPLOYEE" | "inventory.MANAGER") =>
    profile === "EMPLOYEE"
      ? module.permissions.grants!.EMPLOYEE!
      : module.permissions.profiles!.find(({ key }) => key === profile)!.grants;
  /** A new employee signed in with `profile`'s inventory grants. */
  const as = async (profile: "EMPLOYEE" | "inventory.MANAGER", employeeId?: string) =>
    signedIn(orm, {
      employeeId: employeeId ?? (await seed.employee()).id,
      grants: grants(profile),
    });
  const call = (ctx: SecurityContext, action: string, values: Record<string, unknown>) =>
    service.call(ctx, { action, values });
  /** A new asset of a new model named `name`, added by `ctx`, with these values besides. */
  const addAsset = async (
    ctx: SecurityContext,
    { name = "Laptop", category = OTHER, ...values }: Record<string, unknown> = {},
  ) => {
    const model = await call(ctx, "inventory.addModel", { name, category });
    return (await call(ctx, "inventory.addAsset", { model: model!.id, ...values })) as {
      id: string;
      tag: string;
    };
  };
  return { module, records, registry, ports, service, call, as, addAsset, customFields, pages };
}
