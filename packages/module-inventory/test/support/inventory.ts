import { DecisionsError, type Decisions } from "@getbroccoli/sdk/ai";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { eq, type Orm } from "@getbroccoli/sdk/db";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import {
  PERMISSION_PROFILES,
  type Operation,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import {
  actingAs,
  assembleProfiles,
  checkAppPages,
  checkRecordPorts,
  createAppPageService,
  createEventBus,
  createLogger,
  createNotificationPeopleAdapter,
  createRecordPortService,
  customFieldsService,
  employeeRecordType,
  employeesHandle,
  locationRecordType,
  moduleEmailTemplates,
  notificationFlow,
  recordExportDependencies,
  recordImportService,
  recordsHandle,
  signedIn,
  transactor,
  withFormulaFields,
  withLabels,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { inventoryModule } from "../../src";
import { createAssetAgentToolService } from "../../src/agent";
import {
  ASSET,
  ASSET_RECORD_TYPE,
  CATEGORY as CATEGORY_OBJECT,
  HOLDING,
  MODEL,
  MODEL_RECORD_TYPE,
} from "../../src/app";
import { inventoryModels } from "../../src/db";
import { CATEGORY } from "../../src/domain";

const OTHER = CATEGORY.OTHER;

/** Spreadsheet import with AI off, so columns match header names. */
const AI_OFF: Decisions = {
  decide: () => Promise.reject(new DecisionsError("AI is off.", false)),
};

/**
 * Inventory as the server wires it on `orm`: its record types with formula, label and custom fields,
 * its pages and actions, a records handle that saves custom fields, and notifications whose
 * queued emails `flow` collects.
 */
export async function inventory(orm: Orm, seed: TestSeed) {
  const registry: RecordTypeRegistry = {};
  const logger = createLogger("silent");
  const records = recordsHandle(orm, registry, (...args) => customFields.setFields(...args));
  const notifications: Notifications = {
    trusted: (tx) => flow.notifications.trusted(tx),
    forPageAction: (ctx, tx) => flow.notifications.forPageAction(ctx, tx),
  };
  const employees = employeesHandle(orm);
  const transact = transactor(orm, createEventBus(logger));
  const module = inventoryModule.create({
    orm,
    transact,
    logger,
    records,
    employees,
    notifications,
  });
  const assets = module.recordTypes[ASSET_RECORD_TYPE].port;
  if (!assets) throw new Error("The asset record type has no port.");
  const agentTools = createAssetAgentToolService({ records, employees, assets });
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
        withFormulaFields({
          ...module.recordTypes,
          location: locationRecordType(orm),
          employee: employeeRecordType(orm),
        }),
        orm,
      ),
    ),
  );
  const ports = createRecordPortService(registry, recordExportDependencies(orm, registry));
  const definitions = assembleProfiles(
    [
      {
        id: inventoryModule.id,
        permissions: module.permissions,
        objects: [ASSET, HOLDING, MODEL, CATEGORY_OBJECT],
      },
    ],
    [],
  );
  const people = createNotificationPeopleAdapter({ orm, profiles: definitions });
  const flow = notificationFlow(orm, {
    today: todayInLondon,
    recordTypes: registry,
    emailTemplates: moduleEmailTemplates(
      [{ id: inventoryModule.id, emailTemplates: module.emailTemplates }],
      {
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        isReadable: async (ctx, recordType, recordId) =>
          (await ports.readRecordsByIds(ctx, recordType as RecordType, [recordId])).length > 0,
      },
    ),
  });
  const imports = recordImportService(orm, registry, {
    decisions: AI_OFF,
    setFields: customFields.setFields,
    customFieldIds: (recordType) => customFields.activeFields(recordType).map(({ id }) => id),
    customFieldErrors: customFields.errorsOf,
  });
  const actions = module.pageActions;
  const modules = [{ id: inventoryModule.id, dependsOn: inventoryModule.dependsOn, ...module }];
  checkRecordPorts(modules, { location: locationRecordType(orm) });
  const pages = checkAppPages(modules);
  const service = createAppPageService({
    pages,
    actions,
    records: ports,
    transact,
    logger,
  });
  // Everyone holds the built-in Employee grants, such as reading people, besides a profile's own.
  const grants = (profile: "EMPLOYEE" | "inventory.MANAGER") => [
    ...PERMISSION_PROFILES.EMPLOYEE.grants,
    ...(profile === "EMPLOYEE"
      ? module.permissions.grants!.EMPLOYEE!
      : module.permissions.profiles!.find(({ key }) => key === profile)!.grants),
  ];
  /** A new employee signed in with `profile`'s inventory grants and everyone's. */
  const as = async (profile: "EMPLOYEE" | "inventory.MANAGER", employeeId?: string) =>
    signedIn(orm, {
      employeeId: employeeId ?? (await seed.employee()).id,
      grants: grants(profile),
    });
  /** An admin: Admin holds every operation the module declares. */
  const asAdmin = async (employeeId?: string) =>
    signedIn(orm, {
      employeeId: employeeId ?? (await seed.employee()).id,
      profiles: ["ADMIN"],
      definitions,
    });
  /** `actor` acting as a new inventory manager. */
  const actingAsManager = async (actor: SecurityContext) =>
    actingAs(orm, {
      actor,
      employeeId: (await seed.employee()).id,
      profiles: ["EMPLOYEE", "inventory.MANAGER"],
      definitions,
    });
  /**
   * An employee whose custom profile holds these operations and the employee grants, so a category
   * action can be allowed without the inventory manager profile.
   */
  const holding = async (operations: readonly Operation[], employeeId?: string) =>
    signedIn(orm, {
      employeeId: employeeId ?? (await seed.employee()).id,
      profiles: ["custom.inventory"],
      definitions: {
        ...definitions,
        "custom.inventory": {
          builtIn: false,
          grants: definitions.EMPLOYEE.grants,
          operations: [...operations],
        },
      },
    });
  /**
   * That person, signed in through a connected agent. The connection's user id is the one
   * `signedIn` uses, so the agent is the same person.
   */
  const agent = async (profile: "EMPLOYEE" | "inventory.MANAGER", employeeId?: string) => {
    const id = employeeId ?? (await seed.employee()).id;
    const scopes = ["broccoli:read"];
    const { connectionId } = await seed.agentConnection({ userId: `test-${id}`, scopes });
    return signedIn(orm, {
      employeeId: id,
      grants: grants(profile),
      agentConnection: { id: connectionId, scopes },
    });
  };
  const call = (ctx: SecurityContext, action: string, values: Record<string, unknown>) =>
    service.call(ctx, { action, values });
  /** A new record of the type, added by `ctx` as its New dialog does. */
  const create = (ctx: SecurityContext, recordType: RecordType, values: Record<string, unknown>) =>
    transact((tx) => records.create(ctx, tx, { recordType, values }));
  /** A new asset of the model named `name`, which is added first when there is none, added by `ctx`, with these values besides. */
  const addAsset = async (
    ctx: SecurityContext,
    { name = "Laptop", category = OTHER, ...values }: Record<string, unknown> = {},
  ) => {
    const [existing] = await orm
      .select({ id: inventoryModels.id })
      .from(inventoryModels)
      .where(eq(inventoryModels.name, String(name)));
    const model = existing ?? (await create(ctx, MODEL_RECORD_TYPE, { name, category }));
    const asset = await create(ctx, ASSET_RECORD_TYPE, { model: model.id, ...values });
    return { id: asset.id, tag: String(asset.values.tag) };
  };
  return {
    module,
    transact,
    records,
    registry,
    ports,
    service,
    call,
    create,
    imports,
    as,
    asAdmin,
    actingAsManager,
    holding,
    agent,
    agentTools,
    employees,
    notifications,
    addAsset,
    customFields,
    pages,
    flow,
  };
}
