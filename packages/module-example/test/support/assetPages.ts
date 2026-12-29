import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type SecurityContext } from "@getbroccoli/sdk/security";
import {
  checkAppPages,
  createAppPageService,
  createEventBus,
  createLogger,
  createRecordPortService,
  employeesHandle,
  recordsHandle,
  signedIn,
  testTransactor,
  transactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

const ASSET_TYPE = "acme.example.Asset";

export function assetPages(
  orm: Orm,
  seed: TestSeed,
  pageActions?: Parameters<typeof createAppPageService>[0]["actions"],
) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  // The page's own calls stay registered, so a test replaces only the actions it means to.
  const actions = { ...module.pageActions, ...pageActions };
  const pages = checkAppPages([
    { id: "acme.example", dependsOn: [], ...module, pageActions: actions },
  ]);
  const logger = createLogger("silent");
  const ports = createRecordPortService(module.recordTypes);
  const bus = createEventBus(logger);
  const service = createAppPageService({
    pages,
    actions,
    records: ports,
    transact: transactor(orm, bus),
    logger,
  });
  const grantsOf = (key: string) =>
    key === "EMPLOYEE"
      ? module.permissions.grants!.EMPLOYEE!
      : module.permissions.profiles!.find((profile) => profile.key === key)!.grants;
  const as = async (profile: string) =>
    signedIn(orm, {
      employeeId: (await seed.employee()).id,
      grants: grantsOf(profile),
    });
  const profiles = {
    ...PERMISSION_PROFILES,
    ...Object.fromEntries(
      module.permissions.profiles!.map(({ key, grants }) => [
        key,
        { builtIn: false, grants, operations: [] },
      ]),
    ),
  };
  const { recordTypes } = module;
  const records = recordsHandle(orm, recordTypes);
  const transact = testTransactor(orm);
  return {
    service,
    ports,
    as,
    grantsOf,
    profiles,
    bus,
    recordTypes,
    /** Adds an asset as the page's Save does. */
    addAsset: (ctx: SecurityContext, name: string) =>
      transact((tx) => records.create(ctx, tx, { recordType: ASSET_TYPE, values: { name } })),
    /** Renames an asset as its page's title form does. */
    renameAsset: (ctx: SecurityContext, recordId: string, name: string) =>
      transact((tx) =>
        records.saveField(ctx, tx, {
          recordType: ASSET_TYPE,
          recordId,
          field: "name",
          value: name,
        }),
      ),
  };
}
