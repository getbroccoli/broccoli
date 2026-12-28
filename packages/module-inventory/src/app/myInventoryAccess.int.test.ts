import type { SecurityContext } from "@getbroccoli/sdk/security";

import { expect, inventory, joinedEmployee, test } from "#test/support";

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

test("Inventory is one menu entry, and its company tabs are the inventory manager's", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const employee = await kit.as("EMPLOYEE");
  const manager = await kit.as("inventory.MANAGER");
  const admin = await kit.asAdmin();
  const entry = { path: "/my-inventory", tabPages: ["/inventory"] };

  for (const person of [employee, manager, admin]) {
    expect(kit.service.menu(person)).toEqual([expect.objectContaining(entry)]);
  }
  expect(await tabsOf(kit, employee, "/my-inventory")).toEqual(["My assets", "My team"]);
  const all = ["My assets", "My team", "All assets", "Models"];
  expect(await tabsOf(kit, manager, "/my-inventory")).toEqual(all);
  expect(await tabsOf(kit, admin, "/my-inventory")).toEqual(all);
});

test("the old catalogue address still opens, and an asset's page below it", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const manager = await kit.as("inventory.MANAGER");
  const asset = await kit.addAsset(manager);

  expect(await tabsOf(kit, manager, "/inventory")).toEqual(["My assets", "All assets", "Models"]);
  expect(await kit.service.open(manager, `/inventory/assets/${asset.id}`)).toMatchObject({
    path: "/inventory/assets/:asset",
  });
});

/** The labels of the tabs a person gets on a page, in order. */
async function tabsOf(
  { service }: Awaited<ReturnType<typeof inventory>>,
  person: SecurityContext,
  path: string,
) {
  const { elements } = (await service.open(person, path))!.spec;
  return elements.tabs!.children.map((key) => {
    const tab = elements[key]!;
    return tab.type === "Tab" ? tab.props.label : key;
  });
}
