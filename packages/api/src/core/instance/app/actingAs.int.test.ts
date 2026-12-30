import type { ApplicationError } from "@getbroccoli/sdk";
import {
  PERMISSION_PROFILES,
  type ProfileDefinitions,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import { type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import { onTestFinished, vi } from "vitest";

import {
  ADMIN,
  answeredOrWaitingFor,
  employeeDirectory,
  employeeInviteService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  expireInvite,
  INVITE_ENDINGS,
  invitedProfilesReader,
  lockWait,
  permissionCheckService,
  recordHistory,
  signedIn,
  test,
  user,
} from "#test/support";

import { session } from "../../auth";
import { createLogger } from "../../logger";
import { createActingAsService } from "./actingAsService";

test("an admin may act as any other employee", async ({ orm, seed }) => {
  const admin = await seed.employee();
  const employees = await seed.employees(2);
  const ctx = signedIn(orm, { employeeId: admin.id, profiles: ["EMPLOYEE", "ADMIN"] });
  const ids = employees.map(({ id }) => id);

  expect(await actingAs(orm).actableEmployees(ctx, ids)).toEqual(new Set(ids));
});

test("the owner may act as an admin", async ({ orm, seed }) => {
  const admin = await seed.user({ email: "casey@example.com", permissionProfiles: ["ADMIN"] });
  const employee = await seed.employee({ userId: admin.id });
  const ctx = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "OWNER"] });

  expect(await actingAs(orm).actableEmployees(ctx, [employee.id])).toEqual(new Set([employee.id]));
});

test("a manager may act as a direct report", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm).actableEmployees(ctx, [report.id])).toEqual(new Set([report.id]));
});

test("a manager may not act as someone below a direct report", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  const indirect = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(indirect.id, report.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm).actableEmployees(ctx, [indirect.id])).toEqual(new Set());
});

test("an employee may not act as an unrelated colleague or their own manager", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const colleague = await seed.employee();
  const manager = await seed.employee();
  await seed.manager(employee.id, manager.id);
  const ctx = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm).actableEmployees(ctx, [colleague.id, manager.id])).toEqual(new Set());
});

test("even an owner may not act as themselves", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const ctx = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE", "OWNER"] });

  expect(await actingAs(orm).actableEmployees(ctx, [employee.id])).toEqual(new Set());
});

test("refuses a second start from a caller who read the session before acting began", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const first = await seed.employee();
  const other = await seed.employee();
  const sessionId = await seedSession(orm, owner.user!.userId);
  const service = actingAs(orm);
  await service.startActing(owner, { sessionId, employeeId: first.id });

  await expect(
    service.startActing(owner, { sessionId, employeeId: other.id }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You are acting as someone already.",
  });
  expect(await orm.select({ employeeId: session.actingAsEmployeeId }).from(session)).toEqual([
    { employeeId: first.id },
  ]);
});

test("ending ineligible acting keeps a newer selection in the same session", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const former = await seed.employee();
  const current = await seed.employee();
  const sessionId = await seedSession(orm, owner.user!.userId);
  const service = actingAs(orm);
  const earlier = { sessionId, employeeId: former.id };
  await service.startActing(owner, earlier);
  await service.stopActing(owner, sessionId);
  await service.startActing(owner, { sessionId, employeeId: current.id });
  await employeeServices(orm).deleteEmployee(owner, { id: former.id });

  expect(await service.resolveActing(owner, earlier)).toBeNull();

  expect(await orm.select({ employeeId: session.actingAsEmployeeId }).from(session)).toEqual([
    { employeeId: current.id },
  ]);
});

test("someone already acting may not act as anyone else", async ({ orm, seed }) => {
  const admin = await seed.user({ email: "casey@example.com", permissionProfiles: ["ADMIN"] });
  const employee = await seed.employee({ userId: admin.id });
  const other = await seed.employee();
  const actor = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
  const service = actingAs(orm);
  const acting = await service.resolveActing(actor, {
    sessionId: "session",
    employeeId: employee.id,
  });
  expect(acting).not.toBeNull();

  expect(await service.actableEmployees(acting!, [other.id])).toEqual(new Set());
});

test("a manager may not act as a direct report who holds a profile they lack", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const admin = await seed.user({ email: "casey@example.com", permissionProfiles: ["ADMIN"] });
  const report = await seed.employee({ userId: admin.id });
  await seed.manager(report.id, manager.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm).actableEmployees(ctx, [report.id])).toEqual(new Set());
});

test("an admin may not act as the owner's employee", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const ctx = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });

  expect(await actingAs(orm).actableEmployees(ctx, [employee.id])).toEqual(new Set());
});

test("acting uses the employee's live profiles and keeps the signed-in actor", async ({
  orm,
  seed,
}) => {
  const joined = await seed.user({ email: "casey@example.com", permissionProfiles: ["ADMIN"] });
  const employee = await seed.employee({ userId: joined.id });
  const actor = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN", "OWNER"] });
  const service = actingAs(orm);
  const session = { sessionId: "session", employeeId: employee.id };

  const before = await service.resolveActing(actor, session);
  expect(before?.user?.permissionProfiles).toEqual(["EMPLOYEE", "ADMIN"]);
  await employeeServices(orm).setPermissionProfiles(actor, { id: employee.id, profiles: [] });
  const after = await service.resolveActing(actor, session);

  expect(after?.actor).toEqual(actor.user);
  expect(after?.user).toEqual({
    ...actor.user,
    employeeId: employee.id,
    isOwner: false,
    permissionProfiles: ["EMPLOYEE"],
  });
});

test("acting ends when a direct report moves to another manager", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const other = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const caller = () => signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const session = { sessionId: "session", employeeId: report.id };
  const service = actingAs(orm);
  expect(await service.resolveActing(caller(), session)).not.toBeNull();

  await seed.manager(report.id, other.id);

  expect(await service.resolveActing(caller(), session)).toBeNull();
});

test("a change made while acting names the signed-in user as its change author", async ({
  orm,
  seed,
}) => {
  const joined = await seed.user({ email: "casey@example.com" });
  const employee = await seed.employee({ userId: joined.id });
  const actor = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
  const acting = await actingAs(orm).resolveActing(actor, {
    sessionId: "session",
    employeeId: employee.id,
  });
  expect(acting).not.toBeNull();

  await employeeServices(orm).updateEmployee(acting!, { id: employee.id, firstName: "Rowan" });

  const history = await recordHistory.read(orm, "employee", employee.id, {});
  expect(history.edges.map(({ node }) => node.author)).toMatchObject([
    { kind: "SIGNED_IN_USER", id: actor.user!.userId },
  ]);
});

test("a report's extra profile prevents acting as them only while its module is loaded", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const user = await seed.user({
    email: "report@example.com",
    permissionProfiles: ["example.DISPATCHER"],
  });
  const report = await seed.employee({ userId: user.id });
  await seed.manager(report.id, manager.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm, EXAMPLE_PROFILES).actableEmployees(ctx, [report.id])).toEqual(
    new Set(),
  );
  expect(await actingAs(orm).actableEmployees(ctx, [report.id])).toEqual(new Set([report.id]));
});

test.for([
  { caller: "the owner", profiles: ["OWNER"] },
  { caller: "an admin who holds it", profiles: ["ADMIN", "example.DISPATCHER"] },
])(
  "$caller may act as someone whose invite gives a profile",
  async ({ profiles }, { orm, seed }) => {
    const owner = await seed.owner();
    const invited = await seed.employee();
    await invite(orm, owner, invited.id, ["example.DISPATCHER"]);
    const ctx = signedIn(orm, {
      employeeId: null,
      profiles: ["EMPLOYEE", ...profiles],
      definitions: EXAMPLE_PROFILES,
    });

    expect(await actingAs(orm, EXAMPLE_PROFILES).actableEmployees(ctx, [invited.id])).toEqual(
      new Set([invited.id]),
    );
  },
);

test("a manager may act as an invited direct report, not as an invited person further down", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const manager = await seed.employee();
  const report = await seed.employee();
  const further = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(further.id, report.id);
  await invite(orm, owner, report.id, []);
  await invite(orm, owner, further.id, []);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  expect(await actingAs(orm).actableEmployees(ctx, [report.id, further.id])).toEqual(
    new Set([report.id]),
  );
});

test.for([
  { caller: "an admin", profiles: ["ADMIN"], isManager: false },
  { caller: "their manager", profiles: [], isManager: true },
])(
  "listing, starting and checking agree that $caller needs an invited person's profile until the invite expires",
  async ({ profiles, isManager }, { orm, seed }) => {
    const owner = await seed.owner();
    const account = await seed.user({ email: "casey@example.com", permissionProfiles: profiles });
    const caller = await seed.employee({ userId: account.id });
    const invited = await seed.employee();
    if (isManager) await seed.manager(invited.id, caller.id);
    await invite(orm, owner, invited.id, ["example.DISPATCHER"]);
    const ctx = signedIn(orm, { employeeId: caller.id, profiles: ["EMPLOYEE", ...profiles] });
    const sessionId = await seedSession(orm, account.id);
    const service = actingAs(orm, EXAMPLE_PROFILES);
    const checks = permissionCheckService(orm, { profiles: EXAMPLE_PROFILES });
    const question = { personId: caller.id, subjectId: invited.id, object: "employee" };
    const answers = async () => ({
      listed: [...(await service.actableEmployees(ctx, [invited.id]))],
      started: await service.startActing(ctx, { sessionId, employeeId: invited.id }).then(
        () => "STARTED",
        ({ code }: ApplicationError) => code,
      ),
      checked: (await checks.checkPermission(ADMIN, { ...question, action: "act_as" }))?.reason,
    });
    expect(await answers()).toEqual({
      listed: [],
      started: "FORBIDDEN",
      checked: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
    });

    await expireInvite({ orm, employee: invited });

    expect(await answers()).toEqual({
      listed: [invited.id],
      started: "STARTED",
      checked: "ALLOWED_BY_GRANT",
    });
  },
);

test.for([
  { caller: "an admin", profiles: ["ADMIN"], isManager: false },
  { caller: "their manager", profiles: [], isManager: true },
])(
  "$caller who lacks an invited person's profile may not start acting as them while they join",
  async ({ profiles, isManager }, { orm, seed, transact }) => {
    const owner = await seed.owner();
    const account = await seed.user({ email: "casey@example.com", permissionProfiles: profiles });
    const caller = await seed.employee({ userId: account.id });
    const invited = await seed.employee();
    if (isManager) await seed.manager(invited.id, caller.id);
    const [sent] = await invite(orm, owner, invited.id, ["example.DISPATCHER"]);
    const ctx = signedIn(orm, { employeeId: caller.id, profiles: ["EMPLOYEE", ...profiles] });
    const sessionId = await seedSession(orm, account.id);
    const wait = lockWait(orm);
    const joining = wait.beforeCommit(transact)(async (tx) => {
      await acceptInvite(orm, tx, sent!.link!);
      // Whoever reads invites now waits for the commit, so the start overlaps the acceptance.
      await ormOf(tx).execute(sql`lock table employee_invites`);
    });

    const [joined, started] = await wait.during(joining, () =>
      actingAs(orm, EXAMPLE_PROFILES).startActing(ctx, { sessionId, employeeId: invited.id }),
    );

    expect(joined).toMatchObject({ status: "fulfilled" });
    expect(started).toMatchObject({ status: "rejected", reason: { code: "FORBIDDEN" } });
  },
);

test.for([
  { joining: "succeeds", failure: null, started: "FORBIDDEN", profiles: undefined },
  {
    joining: "fails",
    failure: new Error("Joining failed"),
    started: "STARTED",
    profiles: ["EMPLOYEE"],
  },
])(
  "an admin starting to act as someone whose invite expires while they join gets $started when joining $joining",
  async ({ failure, started, profiles }, { orm, seed, transact }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const owner = await seed.owner();
    const { id: userId } = await seed.user({ email: "casey@example.com" });
    const { id: employeeId } = await seed.employee();
    const [sent] = await invite(orm, owner, employeeId, ["example.DISPATCHER"]);
    const admin = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
    const sessionId = await seedSession(orm, userId);
    let starting: Promise<string> | undefined;

    const failed = await transact(async (tx) => {
      await acceptInvite(orm, tx, sent!.link!);
      vi.setSystemTime(sent!.expiresAt.getTime() + 1);
      starting = actingAs(orm, EXAMPLE_PROFILES)
        .startActing(admin, { sessionId, employeeId })
        .then(
          () => "STARTED",
          ({ code }: ApplicationError) => code,
        );
      await answeredOrWaitingFor(orm, tx, starting);
      if (failure) throw failure;
    }).then(
      () => null,
      (error: unknown) => error,
    );

    expect(failed).toBe(failure);
    expect(await starting).toBe(started);
    expect(await actingProfiles(orm, admin, employeeId)).toEqual(profiles);
  },
);

test.for(INVITE_ENDINGS)(
  "acting as an invited person drops to Employee once their invite $ending",
  async ({ end }, { orm, seed }) => {
    const owner = await seed.owner();
    const employee = await seed.employee();
    await invite(orm, owner, employee.id, ["example.DISPATCHER"]);
    const profiles = () => actingProfiles(orm, owner, employee.id);
    expect(await profiles()).toEqual(["EMPLOYEE", "example.DISPATCHER"]);

    await end({ orm, owner, employee });

    expect(await profiles()).toEqual(["EMPLOYEE"]);
  },
);

test("acting as an invited person follows changes to their invite and lasts once they join", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const { id } = await seed.employee();
  const [sent] = await invite(orm, owner, id, []);
  const people = employeeServices(orm, { profiles: EXAMPLE_PROFILES });
  const change = { employeeIds: [id], give: [], remove: [] };
  const profiles = () => actingProfiles(orm, owner, id);
  expect(await profiles()).toEqual(["EMPLOYEE"]);

  await people.changePermissionProfiles(owner, { ...change, give: ["example.DISPATCHER"] });
  expect(await profiles()).toEqual(["EMPLOYEE", "example.DISPATCHER"]);

  await people.changePermissionProfiles(owner, { ...change, remove: ["example.DISPATCHER"] });
  expect(await profiles()).toEqual(["EMPLOYEE"]);

  await people.changePermissionProfiles(owner, { ...change, give: ["example.DISPATCHER"] });
  await transact((tx) => acceptInvite(orm, tx, sent!.link!));
  expect(await profiles()).toEqual(["EMPLOYEE", "example.DISPATCHER"]);
});

test("acting ends when the person's invite gains a profile the signed-in admin lacks", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const { id: userId } = await seed.user({ email: "casey@example.com" });
  const { id } = await seed.employee();
  await invite(orm, owner, id, []);
  const admin = () => signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
  const selection = { sessionId: await seedSession(orm, userId), employeeId: id };
  const service = actingAs(orm, EXAMPLE_PROFILES);
  await service.startActing(admin(), selection);

  await employeeServices(orm, { profiles: EXAMPLE_PROFILES }).changePermissionProfiles(owner, {
    employeeIds: [id],
    give: ["example.DISPATCHER"],
    remove: [],
  });

  expect(await service.resolveActing(admin(), selection)).toBeNull();
  expect(await orm.select({ employeeId: session.actingAsEmployeeId }).from(session)).toEqual([
    { employeeId: null },
  ]);
});

test("a change only an invited person's profile allows names the signed-in user as its author", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const invited = await seed.employee();
  const colleague = await seed.employee();
  await invite(orm, owner, invited.id, ["ADMIN"]);
  const acting = await actingAs(orm).resolveActing(owner, {
    sessionId: "session",
    employeeId: invited.id,
  });

  await employeeServices(orm).updateEmployee(acting!, { id: colleague.id, firstName: "Rowan" });

  const history = await recordHistory.read(orm, "employee", colleague.id, {});
  expect(history.edges.map(({ node }) => node.author)).toMatchObject([
    { kind: "SIGNED_IN_USER", id: owner.user!.userId },
  ]);
});

function actingAs(orm: Orm, profiles: ProfileDefinitions = PERMISSION_PROFILES) {
  return createActingAsService({
    orm,
    directory: employeeDirectory(orm),
    readInvitedProfiles: invitedProfilesReader(orm),
    profiles,
    logger: createLogger("silent"),
  });
}

async function seedSession(orm: Orm, userId: string) {
  const id = "browser-session";
  await orm.insert(session).values({
    id,
    userId,
    token: "session-token",
    expiresAt: new Date("2099-01-01T00:00:00Z"),
  });
  return id;
}

function invite(orm: Orm, owner: SecurityContext, employeeId: string, profiles: string[]) {
  return employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
    owner,
    { employeeIds: [employeeId], profiles },
    "https://copy.example.com",
  );
}

/** Joins the invited person with a new user, as the invite page does. */
function acceptInvite(orm: Orm, tx: Tx, link: string) {
  return employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).accept(
    tx,
    new URL(link).hash.slice(1),
    async (account) => {
      const [joined] = await ormOf(tx)
        .insert(user)
        .values({ ...account, id: "invited-user" })
        .returning({ id: user.id });
      return { user: joined! };
    },
  );
}

/** What one request of the actor's session may do as the employee. */
async function actingProfiles(orm: Orm, actor: SecurityContext, employeeId: string) {
  const acting = await actingAs(orm, EXAMPLE_PROFILES).resolveActing(actor, {
    sessionId: "session",
    employeeId,
  });
  return acting?.user?.permissionProfiles;
}
