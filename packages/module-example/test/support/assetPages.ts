import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import {
  checkAppPages,
  createAppPageService,
  createEventBus,
  createLogger,
  createRecordPortService,
  employeesHandle,
  recordsHandle,
  signedIn,
  transactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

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
  return { service, ports, as, grantsOf, profiles, bus, recordTypes: module.recordTypes };
}
