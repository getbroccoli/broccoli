import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { expect, inventory, joinedEmployee, signedIn, test } from "#test/support";

test("the hand-out email opens the holder's inventory", async ({ orm, seed }) => {
  await seed.mailSettings();
  const { as, addAsset, call, flow } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const aisha = await joinedEmployee(seed, "Aisha", "Begum");
  const asset = await addAsset(manager, { name: "MacBook Air 13", tag: "00057" });

  await call(manager, "inventory.handOut", {
    assetId: asset.id,
    holder: aisha.id,
    conditionOut: "GOOD",
  });
  await flow.deliver();
  const [message] = flow.mail.messages;
  const content = message!.template.render(message!.values);

  expect(message!.to).toBe(aisha.email);
  expect(content.subject).toBe("MacBook Air 13 · 00057 was handed to you");
  expect(content.blocks).toContainEqual(
    expect.objectContaining({
      type: "button",
      label: "Open asset",
      link: "https://broccoli.example.com/my-inventory/00057",
    }),
  );
});

test("Inventory is in Main for everyone and in Management for the inventory manager", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const employee = await kit.as("EMPLOYEE");
  const person = await seed.employee({ firstName: "Olivia", lastName: "Grant" });
  const managerGrants = kit.module.permissions.profiles!.find(
    (profile) => profile.key === "inventory.MANAGER",
  )!.grants;
  const olivia = signedIn(orm, {
    employeeId: person.id,
    profiles: ["EMPLOYEE", "inventory.MANAGER"],
    definitions: {
      ...PERMISSION_PROFILES,
      EMPLOYEE: {
        ...PERMISSION_PROFILES.EMPLOYEE,
        grants: [
          ...PERMISSION_PROFILES.EMPLOYEE.grants,
          ...kit.module.permissions.grants!.EMPLOYEE!,
        ],
      },
      "inventory.MANAGER": { builtIn: false, grants: managerGrants, operations: [] },
    },
  });
  const main = { label: "Inventory", path: "/my-inventory", section: "MAIN" };
  const management = { label: "Inventory", path: "/inventory", section: "MANAGEMENT" };

  const employeeMenu = kit.service.menu(employee);
  const managerMenu = kit.service.menu(olivia);
  const mine = await kit.service.open(employee, "/my-inventory");

  expect(employeeMenu).toContainEqual(expect.objectContaining(main));
  expect(employeeMenu.map(({ path }) => path)).not.toContain("/inventory");
  expect(managerMenu).toEqual(
    expect.arrayContaining([expect.objectContaining(main), expect.objectContaining(management)]),
  );
  expect(JSON.stringify(mine!.spec)).toContain(
    "What the company gave you, and how to get help with it.",
  );
  expect(JSON.stringify(mine!.spec)).toContain("Nothing is in your name yet.");
  expect(JSON.stringify(mine!.spec)).toContain("My team");
  expect(
    await kit.service.open(olivia, `/inventory/assets/${(await kit.addAsset(olivia)).id}`),
  ).toMatchObject({ path: "/inventory/assets/:asset" });
});
