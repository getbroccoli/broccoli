import { expect, laptopForSam, test } from "#test/support";

test("the emails name the asset's tag as it is now, not as it was handed out", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, laptop, delivered } = await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });
  await call(manager, "inventory.setAssetTag", { assetId: laptop.id, tag: "IT-7" });

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "GOOD",
  });

  expect((await delivered()).map(({ subject }) => subject)).toEqual([
    "Laptop · IT-7 was handed to you",
    "Laptop · IT-7 was taken back",
  ]);
});

test("the taken back email says nothing about a condition nobody recorded", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, laptop, delivered } = await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", { assetId: laptop.id, holder: sam.id });

  await call(manager, "inventory.takeBack", { assetId: laptop.id, outcome: "RETURNED" });

  const [, mail] = await delivered();
  expect(mail).toMatchObject({ subject: `Laptop · ${laptop.tag} was taken back` });
  expect(JSON.stringify(mail!.blocks)).not.toMatch(/came back|lost/i);
});
