import { addDays, formatDay, todayInLondon } from "@getbroccoli/sdk/dates";

import { expect, laptopForSam, test } from "#test/support";

const TODAY = todayInLondon();
const YESTERDAY = addDays(TODAY, -1);
const LAST_WEEK = addDays(TODAY, -7);

test("handing a laptop to Sam until yesterday puts it in Overdue and emails Sam", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, laptop, readAsset, holdings, overdue, delivered } =
    await laptopForSam(orm, seed);

  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: LAST_WEEK,
    returnBy: YESTERDAY,
    conditionOut: "GOOD",
  });

  expect(await readAsset()).toMatchObject({
    status: "ASSIGNED",
    holder: sam.id,
    holderSince: LAST_WEEK,
    returnBy: YESTERDAY,
    location: null,
  });
  expect(await holdings()).toEqual([
    expect.objectContaining({ holder: sam.id, from: LAST_WEEK, until: null, conditionOut: "GOOD" }),
  ]);
  expect(await overdue()).toEqual([laptop.id]);
  const [mail, ...others] = await delivered();
  expect(others).toEqual([]);
  expect(mail).toMatchObject({ to: sam.email, subject: "Laptop · 00001 was handed to you" });
  expect(mail!.blocks).toContainEqual({
    type: "paragraph",
    text: `Return it by ${formatDay(YESTERDAY, TODAY)}.`,
  });
});

test("taking it back as Worn at London office returns it to stock and closes the holding", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop, readAsset, holdings, overdue, delivered } =
    await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: LAST_WEEK,
    returnBy: YESTERDAY,
    conditionOut: "GOOD",
  });

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "WORN",
    location: london.id,
  });

  expect(await readAsset()).toMatchObject({
    status: "IN_STOCK",
    location: london.id,
    condition: "WORN",
    holder: null,
    holderSince: null,
    returnBy: null,
  });
  expect(await holdings()).toEqual([
    expect.objectContaining({
      holder: sam.id,
      from: LAST_WEEK,
      until: TODAY,
      outcome: "RETURNED",
      conditionOut: "GOOD",
      conditionIn: "WORN",
      location: london.id,
    }),
  ]);
  expect(await overdue()).toEqual([]);
  expect((await delivered()).map(({ to, subject }) => ({ to, subject }))).toEqual([
    { to: sam.email, subject: "Laptop · 00001 was handed to you" },
    { to: sam.email, subject: "Laptop · 00001 was taken back" },
  ]);
  expect((await delivered())[1]!.blocks).toContainEqual(
    expect.objectContaining({ type: "paragraph", text: "It came back worn." }),
  );
});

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

test("takes an asset back without a location", async ({ orm, seed }) => {
  const { call, manager, sam, laptop, readAsset, holdings, history } = await laptopForSam(
    orm,
    seed,
  );
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "WORN",
  });

  expect(await readAsset()).toMatchObject({ status: "IN_STOCK", location: null, holder: null });
  expect(await holdings()).toEqual([
    expect.objectContaining({ outcome: "RETURNED", conditionIn: "WORN", location: null }),
  ]);
  expect((await history())[0]!.reason).toBe("Taken back from Sam Carter, worn");
});

test("marks a held asset lost: Lost, nowhere, and the holding closed as lost", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, laptop, readAsset, holdings, delivered } = await laptopForSam(
    orm,
    seed,
  );
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: YESTERDAY,
    conditionOut: "NEW",
  });

  await call(manager, "inventory.takeBack", { assetId: laptop.id, outcome: "LOST" });

  expect(await readAsset()).toMatchObject({
    status: "LOST",
    location: null,
    holder: null,
    holderSince: null,
    condition: "NEW",
  });
  expect(await holdings()).toEqual([
    expect.objectContaining({
      from: YESTERDAY,
      until: TODAY,
      outcome: "LOST",
      conditionIn: null,
      location: null,
      conditionChange: "New",
      returned: "LOST",
    }),
  ]);
  const lostMail = (await delivered())[1]!;
  expect(lostMail.subject).toBe("Laptop · 00001 was marked lost");
  expect(lostMail.blocks).toContainEqual(
    expect.objectContaining({
      type: "paragraph",
      text: "It is no longer in your name. If you find it, hand it in.",
    }),
  );
});

test("writes one history line on the asset for each hand out and take back", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop, history } = await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "WORN",
    location: london.id,
  });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "WORN",
  });
  await call(manager, "inventory.takeBack", { assetId: laptop.id, outcome: "LOST" });

  expect(
    (await history()).slice(0, 4).map(({ cause, reason }) => ({ kind: cause.kind, reason })),
  ).toEqual([
    { kind: "inventory.marked_lost", reason: "Marked lost while with Sam Carter" },
    { kind: "inventory.handed_out", reason: "Handed out to Sam Carter" },
    {
      kind: "inventory.taken_back",
      reason: "Taken back from Sam Carter, worn, kept at London office",
    },
    { kind: "inventory.handed_out", reason: "Handed out to Sam Carter" },
  ]);
  const [, , takenBack, handedOut] = await history();
  expect(handedOut!.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ field: "status", oldValue: "IN_STOCK", newValue: "ASSIGNED" }),
      expect.objectContaining({ field: "holder", newValue: sam.id, newLabel: "Sam Carter" }),
    ]),
  );
  expect(takenBack!.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ field: "status", oldValue: "ASSIGNED", newValue: "IN_STOCK" }),
      expect.objectContaining({ field: "holder", oldValue: sam.id, oldLabel: "Sam Carter" }),
      expect.objectContaining({
        field: "location",
        newValue: london.id,
        newLabel: "London office",
      }),
      expect.objectContaining({ field: "condition", oldValue: "GOOD", newValue: "WORN" }),
    ]),
  );
  expect(takenBack!.changes.map(({ field }) => field)).not.toContain("returnBy");
});

test("lists every holding of an asset, newest first, as the Holders table shows it", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop, holdings } = await laptopForSam(orm, seed);
  const ada = await seed.employee({ firstName: "Ada", lastName: "Lane" });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: addDays(TODAY, -10),
    conditionOut: "GOOD",
  });
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    until: addDays(TODAY, -5),
    outcome: "RETURNED",
    conditionIn: "WORN",
    location: london.id,
  });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: ada.id,
    conditionOut: "GOOD",
  });

  expect(await holdings()).toEqual([
    expect.objectContaining({
      holder: ada.id,
      until: null,
      heldUntil: "Now",
      conditionChange: "Good",
      returned: null,
    }),
    expect.objectContaining({
      holder: sam.id,
      until: addDays(TODAY, -5),
      heldUntil: formatDay(addDays(TODAY, -5), TODAY),
      conditionChange: "Good → Worn",
      returned: "RETURNED",
    }),
  ]);
});

test("the holder reads their open holding and the asset, then only the closed holding", async ({
  orm,
  seed,
}) => {
  const { call, as, ports, manager, sam, london, laptop } = await laptopForSam(orm, seed);
  const asSam = await as("EMPLOYEE", sam.id);
  const someoneElse = await as("EMPLOYEE");
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });
  const holdingsOf = async (ctx: typeof asSam) =>
    (await ports.listRecords(ctx, "inventory.Holding", {})).edges.map(({ node }) => node.values);
  const assetsOf = async (ctx: typeof asSam) =>
    (await ports.readRecordsByIds(ctx, "inventory.Asset", [laptop.id])).map(({ id }) => id);

  expect(await holdingsOf(asSam)).toEqual([expect.objectContaining({ until: null })]);
  expect(await assetsOf(asSam)).toEqual([laptop.id]);
  expect(await holdingsOf(someoneElse)).toEqual([]);
  expect(await assetsOf(someoneElse)).toEqual([]);

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "GOOD",
    location: london.id,
  });

  expect(await holdingsOf(asSam)).toEqual([expect.objectContaining({ until: TODAY })]);
  expect(await assetsOf(asSam)).toEqual([]);
});

test("a holding and its email name the year of a day in another year", async ({ orm, seed }) => {
  const { call, manager, sam, london, laptop, holdings, delivered } = await laptopForSam(orm, seed);
  const nextYear = Number(TODAY.slice(0, 4)) + 1;
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: "2023-03-10",
    returnBy: `${nextYear}-01-05`,
    conditionOut: "GOOD",
  });
  const [mail] = await delivered();
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    until: "2024-03-12",
    outcome: "RETURNED",
    conditionIn: "GOOD",
    location: london.id,
  });

  expect(mail!.blocks).toContainEqual({
    type: "paragraph",
    text: `Return it by 5 Jan ${nextYear}.`,
  });
  expect(await holdings()).toMatchObject([{ heldUntil: "12 Mar 2024" }]);
});
