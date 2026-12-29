import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  customFieldsService,
  employeeServices,
  expect,
  permissionCheckService,
  readProfileDefinitions,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

/** A sensitive field no built-in grant names, as the design's National Insurance number. */
const NATIONAL_INSURANCE: CustomFieldDeclaration = {
  id: "example.nationalInsuranceNumber",
  on: "Employee",
  type: "text",
  label: "National Insurance number",
  position: 10,
  sensitive: true,
};
const NI = NATIONAL_INSURANCE.id;

/** A caller who manages permissions but reads only their own employee. */
const MANAGING_PERMISSIONS_READING_SELF: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  EMPLOYEE: {
    builtIn: true,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
    operations: ["MANAGE_PERMISSIONS"],
  },
};

test("answers yes to Ana editing Carl's job title via Employee on all reports, as the real edit does", async ({
  orm,
  seed,
}) => {
  const { ana, carl, hr } = await seedDesignPeople(seed);

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "update",
    object: "employee",
    field: "jobTitle",
    subjectId: carl.id,
  });

  expect(check).toEqual({
    allowed: true,
    reason: "ALLOWED_BY_GRANT",
    profile: "EMPLOYEE",
    scopes: ["all_reports"],
    removedGrant: null,
  });
  const employees = employeeServices(orm);
  await employees.updateEmployee(await asAna(orm, ana.id, hr.key), {
    id: carl.id,
    jobTitle: "Lead",
  });
  expect(await employees.readEmployee(ADMIN, carl.id)).toMatchObject({ jobTitle: "Lead" });
});

test("answers no to Ana cancelling her own time off by Employee's removed built-in grant", async ({
  orm,
  seed,
}) => {
  const { ana } = await seedDesignPeople(seed);

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "delete",
    object: "time_off",
    subjectId: ana.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_BUILT_IN_GRANT_REMOVED",
    profile: "EMPLOYEE",
    scopes: [],
    removedGrant: "time_off.delete.self",
  });
});

test("answers no to Ana viewing Oliver's NI number as HR reaches only direct reports, as the real read does", async ({
  orm,
  seed,
}) => {
  const { oliver, ana, hr } = await seedDesignPeople(seed);
  const customFields = customFieldsService(orm, [{ id: "example", fields: [NATIONAL_INSURANCE] }]);
  await customFields.load();

  const check = await permissionCheckService(orm, { customFields }).checkPermission(ADMIN, {
    personId: ana.id,
    action: "read",
    object: "employee",
    field: NI,
    subjectId: oliver.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_OUT_OF_REACH",
    profile: null,
    scopes: ["direct_reports"],
    removedGrant: null,
  });
  const readings = await customFields.readValues(await asAna(orm, ana.id, hr.key), "employee", [
    oliver.id,
  ]);
  expect(readings.get(oliver.id)!.map(({ field }) => field.id)).not.toContain(NI);
});

test("answers no to Oliver deleting himself as nobody deletes the owner, as the real delete does", async ({
  orm,
  seed,
}) => {
  const { oliver } = await seedDesignPeople(seed);

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: oliver.id,
    action: "delete",
    object: "employee",
    subjectId: oliver.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_OWNER_NEVER_DELETED",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
  const asOliver = signedIn(orm, { employeeId: oliver.id, profiles: ["EMPLOYEE", "OWNER"] });
  await expect(
    employeeServices(orm).deleteEmployee(asOliver, { id: oliver.id }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test.for(["without MANAGE_PERMISSIONS", "acting as someone"] as const)(
  "answers nothing to a caller %s",
  async (caller, { orm, seed }) => {
    const anaUser = await seed.user({ email: "ana@example.com" });
    const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
    const ctx =
      caller === "acting as someone"
        ? actingAs(orm, { actor: ADMIN, employeeId: ana.id, profiles: ["ADMIN"] })
        : signedIn(orm, {
            employeeId: ana.id,
            profiles: ["EMPLOYEE"],
          });

    const check = await permissionCheckService(orm).checkPermission(ctx, {
      personId: ana.id,
      action: "read",
      object: "employee",
      subjectId: ana.id,
    });

    expect(check).toBeNull();
  },
);

test("answers an admin's agent as it answers the admin", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const admin = { employeeId: ana.id, profiles: ["EMPLOYEE", "ADMIN"] };
  const agent = signedIn(orm, {
    ...admin,
    agentConnection: { id: "agent-connection", scopes: ["broccoli:read"] },
  });
  const question = {
    personId: ana.id,
    action: "read",
    object: "employee",
    subjectId: ana.id,
  } as const;
  const service = permissionCheckService(orm);

  const answer = await service.checkPermission(agent, question);

  expect(answer).toMatchObject({ allowed: true });
  expect(answer).toEqual(await service.checkPermission(signedIn(orm, admin), question));
});

test.for(["person", "subject"] as const)(
  "answers nothing about a %s outside the caller's read scope",
  async (outside, { orm, seed }) => {
    const priya = await seed.employee({ firstName: "Priya" });
    const ana = await seed.employee({ firstName: "Ana" });
    const caller = signedIn(orm, {
      employeeId: priya.id,
      profiles: ["EMPLOYEE"],
      definitions: MANAGING_PERMISSIONS_READING_SELF,
    });

    const check = await permissionCheckService(orm).checkPermission(caller, {
      personId: outside === "person" ? ana.id : priya.id,
      action: "read",
      object: "employee",
      subjectId: outside === "subject" ? ana.id : priya.id,
    });

    expect(check).toBeNull();
  },
);

/**
 * The design's people: Oliver owns the workspace, Mia reports to him, Ana reports to Mia and holds
 * HR, Ben reports to Ana and Carl to Ben. HR's grant on Profiles reaches direct reports, every field
 * and the NI number; Employee's `time_off.delete.self` is removed.
 */
async function seedDesignPeople(seed: TestSeed) {
  const owner = await seed.owner();
  const oliver = await seed.employee({ firstName: "Oliver", userId: owner.user!.userId });
  const mia = await seed.employee({ firstName: "Mia" });
  const hr = await seed.permissionProfile({
    label: "HR",
    grants: [
      {
        object: "employee",
        actions: ["read", "update"],
        scope: "direct_reports",
        fields: "*",
        sensitiveFields: [NI],
      },
    ],
  });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [hr.key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(mia.id, oliver.id);
  await seed.manager(ana.id, mia.id);
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["time_off.delete.self"] });
  return { oliver, ana, carl, hr };
}

/** Ana signed in with Employee and HR as the workspace stores them. */
async function asAna(orm: Orm, anaId: string, hrKey: string) {
  return signedIn(orm, {
    employeeId: anaId,
    profiles: ["EMPLOYEE", hrKey],
    definitions: await readProfileDefinitions(orm, PERMISSION_PROFILES),
  });
}
