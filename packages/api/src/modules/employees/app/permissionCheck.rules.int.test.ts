import { type Orm, ormOf, sql } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  answeredOrWaitingFor,
  EMPLOYEE_GRID,
  employeeInviteService,
  employeeServices,
  expect,
  INVITE_ENDINGS,
  permissionCheckService,
  permissionProfileService,
  test,
} from "#test/support";

const ORIGIN = "https://copy.example.com";

test("answers for a person who has not joined from their invite's profiles", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "all" }],
  });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await employeeInviteService(orm).send(owner, { employeeIds: [ben.id], profiles: [key] }, ORIGIN);

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ben.id,
    action: "delete",
    object: "employee",
    subjectId: carl.id,
  });

  expect(check).toEqual({
    allowed: true,
    reason: "ALLOWED_BY_GRANT",
    profile: key,
    scopes: ["all"],
    removedGrant: null,
  });
});

test("answers yes again once a removed built-in grant is reset", async ({ orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["time_off.delete.self"] });
  const profiles = permissionProfileService(orm);
  const { updatedAt } = (await profiles.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  await profiles.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID,
  });

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "delete",
    object: "time_off",
    subjectId: ana.id,
  });

  expect(check).toEqual({
    allowed: true,
    reason: "ALLOWED_BY_GRANT",
    profile: "EMPLOYEE",
    scopes: ["self"],
    removedGrant: null,
  });
});

test("gives no grant from a deactivated profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "all" }],
    active: false,
  });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const carl = await seed.employee({ firstName: "Carl" });

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "delete",
    object: "employee",
    subjectId: carl.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_NO_GRANT",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

test("answers adding one's own time off as a request needing approval", async ({ orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "create",
    object: "time_off",
    subjectId: ana.id,
  });

  expect(check).toEqual({
    allowed: true,
    reason: "ALLOWED_AS_REQUEST_NEEDING_APPROVAL",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

test("answers acting as oneself with the fixed rule, even for an admin", async ({ orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "act_as",
    object: "employee",
    subjectId: ana.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_NEVER_ACTS_AS_THEMSELVES",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

test("answers that the owner may act as someone holding a profile the owner lacks", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const olivia = await seed.employee({ firstName: "Olivia", userId: owner.user!.userId });
  const { key } = await seed.permissionProfile({ label: "HR" });
  const benUser = await seed.user({ email: "ben@example.com", permissionProfiles: [key] });
  const ben = await seed.employee({ firstName: "Ben", userId: benUser.id });

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: olivia.id,
    action: "act_as",
    object: "employee",
    subjectId: ben.id,
  });

  expect(check).toMatchObject({ allowed: true, reason: "ALLOWED_BY_GRANT", profile: "OWNER" });
});

test("answers acting as a report holding a profile the person lacks with the fixed rule", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const benUser = await seed.user({ email: "ben@example.com", permissionProfiles: [key] });
  const ben = await seed.employee({ firstName: "Ben", userId: benUser.id });
  await seed.manager(ben.id, ana.id);

  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId: ana.id,
    action: "act_as",
    object: "employee",
    subjectId: ben.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

test.for([
  {
    carlHolds: "has not joined and holds an open invite with HR",
    reason: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
    scopes: [],
  },
  {
    carlHolds: "holds a deactivated profile",
    reason: "REFUSED_OUT_OF_REACH",
    scopes: ["direct_reports"],
  },
] as const)(
  "answers acting as someone two levels down who $carlHolds with $reason",
  async ({ carlHolds, reason, scopes }, { orm, seed }) => {
    const owner = await seed.owner();
    const { key } = await seed.permissionProfile({
      label: "HR",
      active: carlHolds !== "holds a deactivated profile",
    });
    const anaUser = await seed.user({ email: "ana@example.com" });
    const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
    const ben = await seed.employee({ firstName: "Ben" });
    const carl = await seed.employee({
      firstName: "Carl",
      userId:
        carlHolds === "holds a deactivated profile"
          ? (await seed.user({ email: "carl@example.com", permissionProfiles: [key] })).id
          : null,
    });
    await seed.manager(ben.id, ana.id);
    await seed.manager(carl.id, ben.id);
    if (carlHolds === "has not joined and holds an open invite with HR") {
      await employeeInviteService(orm).send(
        owner,
        { employeeIds: [carl.id], profiles: [key] },
        ORIGIN,
      );
    }

    const check = await permissionCheckService(orm).checkPermission(ADMIN, {
      personId: ana.id,
      action: "act_as",
      object: "employee",
      subjectId: carl.id,
    });

    expect(check).toEqual({
      allowed: false,
      reason,
      profile: null,
      scopes,
      removedGrant: null,
    });
  },
);

test.for(INVITE_ENDINGS)(
  "an invite's profiles count for and against acting as only until it $ending",
  async ({ end }, { orm, seed }) => {
    const owner = await seed.owner();
    const anaUser = await seed.user({ email: "ana@example.com" });
    const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
    const ben = await seed.employee({ firstName: "Ben" });
    const carl = await seed.employee({ firstName: "Carl" });
    await seed.manager(ben.id, ana.id);
    const invite = { employeeIds: [ben.id], profiles: ["ADMIN"] };
    await employeeInviteService(orm).send(owner, invite, ORIGIN);
    const preview = async () => ({
      benHolds: (await employeeServices(orm).readPermissionTest(ADMIN, [ben.id])).get(ben.id)
        ?.profiles,
      benAsCarl: await actAsReason(orm, ben.id, carl.id),
      anaAsBen: await actAsReason(orm, ana.id, ben.id),
    });
    expect(await preview()).toEqual({
      benHolds: ["EMPLOYEE", "ADMIN"],
      benAsCarl: "ALLOWED_BY_GRANT",
      anaAsBen: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
    });

    await end({ orm, owner, employee: ben });

    expect(await preview()).toEqual({
      benHolds: ["EMPLOYEE"],
      benAsCarl: "REFUSED_OUT_OF_REACH",
      anaAsBen: "ALLOWED_BY_GRANT",
    });
  },
);

test("explains acting as someone by the same profiles that decided it while their invite gains one", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  await employeeInviteService(orm).send(owner, { employeeIds: [ben.id], profiles: [] }, ORIGIN);

  const { explaining } = await transact(async (tx) => {
    const people = employeeServices(orm, { transact: (work) => work(tx) });
    const change = { employeeIds: [ben.id], give: [key], remove: [] };
    await people.changePermissionProfiles(ADMIN, change);
    // A check that reads who manages whom now waits for the commit, so it overlaps the change.
    await ormOf(tx).execute(sql`lock table employments`);
    const explaining = actAsAnswer(orm, ana.id, ben.id);
    await answeredOrWaitingFor(orm, tx, explaining);
    return { explaining };
  });

  const before = { allowed: true, reason: "ALLOWED_BY_GRANT" };
  const after = { allowed: false, reason: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES" };
  expect([before, after]).toContainEqual(await explaining);
  expect(await actAsAnswer(orm, ana.id, ben.id)).toEqual(after);
});

test.for(["constructor", "__proto__", "toString"])(
  "refuses the object %s as not allowed",
  async (object, { orm, seed }) => {
    const ana = await seed.employee({ firstName: "Ana" });

    await expect(
      permissionCheckService(orm).checkPermission(ADMIN, {
        personId: ana.id,
        action: "read",
        object,
        subjectId: ana.id,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "object", code: "not_allowed" }],
    });
  },
);

test.for([
  { case: "an unknown object", field: "object", input: { action: "read", object: "payslip" } },
  { case: "an unknown action", field: "action", input: { action: "approve", object: "employee" } },
  {
    case: "an unknown field",
    field: "field",
    input: { action: "read", object: "employee", field: "shoeSize" },
  },
  {
    case: "a field on Delete",
    field: "field",
    input: { action: "delete", object: "employee", field: "jobTitle" },
  },
  {
    case: "a bad id",
    field: "subjectId",
    input: { action: "read", object: "employee", subjectId: "not-a-uuid" },
  },
])("refuses $case as invalid input", async ({ field, input }, { orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });

  await expect(
    permissionCheckService(orm).checkPermission(ADMIN, {
      personId: ana.id,
      subjectId: ana.id,
      ...input,
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", fieldErrors: [{ field }] });
});

/** Why the permission check lets one person act as another, or refuses it. */
async function actAsReason(orm: Orm, personId: string, subjectId: string) {
  return (await actAsAnswer(orm, personId, subjectId)).reason;
}

/** Whether the permission check lets one person act as another, and why. */
async function actAsAnswer(orm: Orm, personId: string, subjectId: string) {
  const check = await permissionCheckService(orm).checkPermission(ADMIN, {
    personId,
    action: "act_as",
    object: "employee",
    subjectId,
  });
  return { allowed: check?.allowed, reason: check?.reason };
}
