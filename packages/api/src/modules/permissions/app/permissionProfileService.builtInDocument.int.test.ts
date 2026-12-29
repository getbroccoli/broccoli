import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  createLogger,
  createRecordHistoryReaderService,
  customFieldsService,
  EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  expect,
  permissionProfileService,
  permissionsModule,
  readProfileDefinitions,
  test,
} from "#test/support";

test("removing Employee's all reports document restriction revokes it from the effective profiles", async ({
  orm,
  transact,
}) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  const submitted = EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT.filter(
    (grant) => !(grant.object === "document" && grant.scope === "all_reports"),
  );

  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: submitted,
  });

  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const documentScopes = definitions.EMPLOYEE.grants
    .filter(({ object }) => object === "document")
    .map(({ scope }) => scope);
  expect(documentScopes).not.toContain("all_reports");
  expect(documentScopes).toContain("self");

  const listed = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  expect(listed.codeGrants.map(({ key }) => key)).toContain("document.read.reports");

  const { edges } = await history.readHistory(ADMIN, "permission_profile", "EMPLOYEE", {});
  expect(edges).toMatchObject([
    {
      node: {
        recordId: "EMPLOYEE",
        operation: "UPDATED",
        changes: [
          {
            field: "grants",
            oldValue: expect.stringContaining(
              "View document (all reports): onlyRecords category: certificates, performance_review",
            ) as string,
            newValue: expect.not.stringContaining(
              "View document (all reports): onlyRecords category: certificates, performance_review",
            ) as string,
          },
        ],
      },
    },
  ]);
});

function profileHistory(orm: Orm, transact: Transact) {
  const { recordTypes } = permissionsModule({
    orm,
    transact,
    profiles: PERMISSION_PROFILES,
    logger: createLogger("silent"),
    customFields: customFieldsService(orm, []),
    recordTypes: () => ({}),
  });
  return createRecordHistoryReaderService(orm, recordTypes ?? {});
}
