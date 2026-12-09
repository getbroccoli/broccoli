import { sql } from "drizzle-orm";
import { ormOf } from "@getbroccoli/sdk/db";
import {
  employeeInviteService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  test,
  user,
} from "#test/support";

test.for([
  { key: "example.DISPATCHER", condition: "even if the module is now off", moduleOff: true },
  {
    key: "custom.fleet.DISPATCHER",
    condition: "when the module namespace starts with custom",
    moduleOff: false,
  },
])(
  "accepting an invite keeps its module profile $condition",
  async ({ key, moduleOff }, { orm, seed, transact }) => {
    const owner = await seed.owner();
    const employee = await seed.employee();
    const loaded = {
      profiles: { ...EXAMPLE_PROFILES, [key]: EXAMPLE_PROFILES["example.DISPATCHER"] },
    };
    const [invite] = await employeeInviteService(orm, loaded).send(
      owner,
      { employeeIds: [employee.id], profiles: [key] },
      "https://copy.example.com",
    );
    expect((await orm.execute(sql`select profiles from employee_invites`)).rows).toEqual([
      { profiles: [key] },
    ]);
    const token = new URL(invite!.link!).hash.slice(1);

    await transact((tx) =>
      employeeInviteService(orm, moduleOff ? undefined : loaded).accept(
        tx,
        token,
        async (account) => {
          const [joined] = await ormOf(tx)
            .insert(user)
            .values({ ...account, id: "invited-user" })
            .returning({ id: user.id });
          return { user: joined! };
        },
      ),
    );

    const profiles = await employeeServices(orm, loaded).readPermissionProfiles(owner, [
      employee.id,
    ]);
    expect(profiles.get(employee.id)).toEqual(["EMPLOYEE", key]);
  },
);

test("resending an invite keeps the profile of a module that is off", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const employee = await seed.employee();
  const employeeIds = [employee.id];
  const origin = "https://copy.example.com";
  await employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
    owner,
    { employeeIds, profiles: ["example.DISPATCHER"] },
    origin,
  );

  await employeeInviteService(orm).send(owner, { employeeIds, profiles: ["ADMIN"] }, origin);

  const open = await orm.execute(sql`
    select profiles from employee_invites
    where accepted_at is null and cancelled_at is null and replaced_at is null
  `);
  expect(open.rows).toEqual([{ profiles: ["ADMIN", "example.DISPATCHER"] }]);
});

test("refuses sending an invite with an unknown profile", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const employee = await seed.employee();

  await expect(
    employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
      owner,
      {
        employeeIds: [employee.id],
        profiles: ["example.UNKNOWN"],
      },
      "https://copy.example.com",
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});
