import { sql } from "drizzle-orm";
import { ormOf, type Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import {
  employeeDirectory,
  employeeInviteService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  test,
  user,
} from "#test/support";

const ORIGIN = "https://copy.example.com";

test("refuses profiles on an invite from someone who manages the workspace but not permissions", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const caller = workspaceManager(orm, await seed.user({ email: "workspace@example.com" }));

  await expect(
    employeeInviteService(orm).send(
      caller,
      { employeeIds: [employee.id], profiles: ["ADMIN"] },
      ORIGIN,
    ),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect((await orm.execute(sql`select 1 from employee_invites`)).rows).toEqual([]);
});

test("lets someone who manages the workspace send an invite without profiles", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const caller = workspaceManager(orm, await seed.user({ email: "workspace@example.com" }));

  const sent = await employeeInviteService(orm).send(
    caller,
    { employeeIds: [employee.id] },
    ORIGIN,
  );

  expect(sent).toHaveLength(1);
});

test("a resend without profiles after the email changed carries none and records it", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const carl = await seed.employee({ firstName: "Carl" });
  const invites = employeeInviteService(orm);
  await invites.send(owner, { employeeIds: [carl.id], profiles: [key] }, ORIGIN);
  await employeeServices(orm).updateEmployee(owner, { id: carl.id, email: "carl.new@example.com" });

  const [resent] = await invites.send(owner, { employeeIds: [carl.id] }, ORIGIN);

  const open = await orm.execute(sql`
    select profiles from employee_invites
    where accepted_at is null and cancelled_at is null and replaced_at is null
  `);
  expect(open.rows).toEqual([{ profiles: [] }]);
  expect(resent!.historyLine.changes).toContainEqual({
    field: "permissionProfiles",
    oldValue: `EMPLOYEE, ${key}`,
    newValue: "EMPLOYEE",
  });
});

test("a resend with profiles after the email changed drops an off module's profile", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const priya = await seed.employee({ firstName: "Priya" });
  const employeeIds = [priya.id];
  await employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
    owner,
    { employeeIds, profiles: ["example.DISPATCHER"] },
    ORIGIN,
  );
  await employeeServices(orm).updateEmployee(owner, { id: priya.id, email: "priya@new.example" });

  await employeeInviteService(orm).send(owner, { employeeIds, profiles: ["ADMIN"] }, ORIGIN);

  const open = await orm.execute(sql`
    select profiles from employee_invites
    where accepted_at is null and cancelled_at is null and replaced_at is null
  `);
  expect(open.rows).toEqual([{ profiles: ["ADMIN"] }]);
});

test("records a custom profile given on an invite in its sent line", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });

  const [sent] = await employeeInviteService(orm).send(
    owner,
    { employeeIds: [ben.id], profiles: [key] },
    ORIGIN,
  );

  expect(sent!.historyLine).toMatchObject({ cause: { kind: "INVITE_SENT" } });
  expect(sent!.historyLine.changes).toContainEqual({
    field: "permissionProfiles",
    oldValue: "EMPLOYEE",
    newValue: `EMPLOYEE, ${key}`,
  });
});

test("names the sender as giver of an invite's custom profile once accepted", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  const invites = employeeInviteService(orm);
  const [sent] = await invites.send(owner, { employeeIds: [ben.id], profiles: [key] }, ORIGIN);
  const token = new URL(sent!.link!).hash.slice(1);

  await transact((tx) =>
    invites.accept(tx, token, async (account) => {
      const [joined] = await ormOf(tx)
        .insert(user)
        .values({ ...account, id: "invited-ben" })
        .returning({ id: user.id });
      return { user: joined! };
    }),
  );

  const employees = employeeServices(orm);
  expect((await employees.readPermissionProfiles(owner, [ben.id])).get(ben.id)).toEqual([
    "EMPLOYEE",
    key,
  ]);
  const givings = await employees.readProfileGivings(owner, key, [ben.id]);
  expect(givings.get(ben.id)?.author).toEqual({
    kind: "SIGNED_IN_USER",
    id: owner.user!.userId,
  });
});

/** A caller whose only extra profile gives `MANAGE_WORKSPACE` and not `MANAGE_PERMISSIONS`. */
function workspaceManager(orm: Orm, { id, email }: { id: string; email: string }) {
  return PrincipalSecurityContext.user(
    {
      userId: id,
      email,
      isOwner: false,
      permissionProfiles: ["EMPLOYEE", "test.WORKSPACE"],
      employeeId: null,
    },
    employeeDirectory(orm),
    {
      profiles: {
        ...PERMISSION_PROFILES,
        "test.WORKSPACE": {
          builtIn: false,
          label: "Workspace",
          description: "Manages the workspace.",
          grants: [],
          operations: ["MANAGE_WORKSPACE"],
        },
      },
    },
  );
}
