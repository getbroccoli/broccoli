import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  expect,
  inventory,
  laptopForSam,
  signedIn,
  test,
  testTransactor,
  type TestSeed,
} from "#test/support";
import { CATEGORY } from "../domain";

const SINCE = addDays(todayInLondon(), -12);
const EARLIER = addDays(SINCE, -10);
const RETURNED = addDays(SINCE, -1);

type Desk = Awaited<ReturnType<typeof laptopForSam>>;

test("Sam's agent lists the laptop he holds and not an earlier one", async ({ orm, seed }) => {
  const { answer, laptop, samId, modelId } = await samsDesk(orm, seed);

  expect(answer.reason).toBeNull();
  expect(answer.hasMore).toBe(false);
  expect(answer.assets).toEqual([
    expect.objectContaining({
      id: laptop.id,
      tag: laptop.tag,
      title: `Laptop · ${laptop.tag}`,
      model: { id: modelId, name: "Laptop" },
      category: { id: CATEGORY.OTHER, name: "Other" },
      status: "ASSIGNED",
      condition: "GOOD",
      serialNumber: null,
      holder: { id: samId, name: "Sam Carter" },
      holderSince: SINCE,
      returnBy: null,
      location: null,
      supportContact: "it@example.com",
      supportInstructions: null,
    }),
  ]);
  expect(JSON.stringify(answer)).not.toContain("purchasePrice");
  expect(JSON.stringify(answer)).not.toContain("189900");
});

test("Sam's agent does not find an asset he no longer holds", async ({ orm, seed }) => {
  const kit = await laptopForSam(orm, seed);
  const earlier = await kit.addAsset(kit.manager, { name: "Office key", tag: "00077" });
  await handTo(kit, kit.manager, earlier.id, kit.sam.id, EARLIER);
  await kit.call(kit.manager, "inventory.takeBack", {
    assetId: earlier.id,
    outcome: "RETURNED",
    until: RETURNED,
    conditionIn: "GOOD",
    location: kit.london.id,
  });

  const answer = await kit.agentTools.findAssets(await kit.agent("EMPLOYEE", kit.sam.id), {
    query: "00077",
  });

  expect(answer).toEqual({
    assets: [],
    hasMore: false,
    reason: 'No asset you can see matches "00077".',
  });
});

test("a manager finds a held asset by its tag, a short number or its model", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee({ firstName: "Ida", lastName: "Nguyen" });
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Carter" });
  const asset = await kit.addAsset(manager, {
    name: "MacBook Pro 14",
    category: CATEGORY.ELECTRONIC_DEVICE,
    tag: "00042",
  });
  await kit.addAsset(manager, { name: "Other phone", tag: "14200" });
  await handTo(kit, manager, asset.id, sam.id);
  const found = async (query: string) =>
    (
      await kit.agentTools.findAssets(await kit.agent("inventory.MANAGER", keeper.id), {
        query,
      })
    ).assets;

  expect(await found("00042")).toMatchObject([{ id: asset.id, holder: holderName(sam) }]);
  expect(await found("42")).toMatchObject([{ id: asset.id, holder: holderName(sam) }]);
  expect(await found("MacBook Pro 14")).toMatchObject([{ id: asset.id, holder: holderName(sam) }]);
});

test("a manager finds an asset of unknown condition held by someone without a work email", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee();
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  const dana = await seed.employee({ firstName: "Dana", lastName: "Reed", email: null });
  const asset = await kit.addAsset(manager, { name: "Old monitor", tag: "00042" });
  await kit.call(manager, "inventory.handOut", { assetId: asset.id, holder: dana.id });

  const answer = await kit.agentTools.findAssets(await kit.agent("inventory.MANAGER", keeper.id), {
    query: "00042",
  });

  expect(answer.assets).toMatchObject([
    { id: asset.id, holder: holderName(dana), condition: null, serialNumber: null },
  ]);
});

test("finds a tag set to a short number, or a short number in a model's name", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee();
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  const short = await kit.addAsset(manager, { name: "Office key" });
  await kit.call(manager, "inventory.setAssetTag", { assetId: short.id, tag: "42" });
  const pixel = await kit.addAsset(manager, { name: "Pixel 9", tag: "PHONE-A" });
  const found = async (query: string) =>
    (await kit.agentTools.findAssets(await kit.agent("inventory.MANAGER", keeper.id), { query }))
      .assets;

  expect(await found("42")).toMatchObject([{ id: short.id }]);
  expect(await found("9")).toMatchObject([{ id: pixel.id }]);

  const padded = await kit.addAsset(manager, { name: "Desk lamp", tag: "00042" });
  expect(await found("42")).toMatchObject([{ id: padded.id }, { id: short.id }]);
});

test("a manager finds a stock asset at its location with no holder", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee();
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  const london = await seed.location("London");
  const chair = await kit.addAsset(manager, {
    name: "Ergonomic office chair",
    tag: "00030",
    location: london.id,
  });

  const answer = await kit.agentTools.findAssets(await kit.agent("inventory.MANAGER", keeper.id), {
    query: "00030",
  });

  expect(answer.assets).toMatchObject([
    { id: chair.id, status: "IN_STOCK", holder: null, location: { id: london.id, name: "London" } },
  ]);
});

test("an employee finds their own and a report's asset, not another team's or stock", async ({
  orm,
  seed,
}) => {
  const kit = await inventory(orm, seed);
  const manager = await kit.as("inventory.MANAGER");
  const tom = await seed.employee({ firstName: "Tom", lastName: "Hughes" });
  const aisha = await seed.employee({ firstName: "Aisha", lastName: "Begum" });
  const priya = await seed.employee({ firstName: "Priya", lastName: "Shah" });
  await seed.manager(aisha.id, tom.id);
  const london = await seed.location("London");
  await handTo(
    kit,
    manager,
    (await kit.addAsset(manager, { name: "Own laptop", tag: "00021" })).id,
    tom.id,
  );
  await handTo(
    kit,
    manager,
    (await kit.addAsset(manager, { name: "Report laptop", tag: "00022" })).id,
    aisha.id,
  );
  await handTo(
    kit,
    manager,
    (await kit.addAsset(manager, { name: "Other laptop", tag: "00023" })).id,
    priya.id,
  );
  await kit.addAsset(manager, { name: "Stock chair", tag: "00024", location: london.id });
  const service = kit.agentTools;
  const agent = await kit.agent("EMPLOYEE", tom.id);

  const seen = await service.findAssets(agent, { query: "laptop" });
  const hidden = await service.findAssets(agent, { query: "00023" });
  const stock = await service.findAssets(agent, { query: "00024" });

  expect(seen.assets.map(({ tag, holder }) => ({ tag, holder }))).toEqual([
    { tag: "00021", holder: holderName(tom) },
    { tag: "00022", holder: holderName(aisha) },
  ]);
  expect(hidden).toEqual({ assets: [], hasMore: false, reason: noMatch("00023") });
  expect(stock).toEqual({ assets: [], hasMore: false, reason: noMatch("00024") });
  expect(await service.findAssets(agent, { query: "no-such-asset" })).toEqual({
    assets: [],
    hasMore: false,
    reason: noMatch("no-such-asset"),
  });
});

test("a manager's agent never hears a purchase price", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const giver = await seed.employee();
  const holder = await seed.employee({ firstName: "Nina", lastName: "Cole" });
  const manager = await kit.as("inventory.MANAGER", giver.id);
  const asset = await kit.addAsset(manager, {
    name: "MacBook Pro 14",
    tag: "00042",
    purchasePrice: { minor: "189900", currency: "GBP" },
  });
  await handTo(kit, manager, asset.id, holder.id);
  const service = kit.agentTools;
  const nina = await kit.agent("inventory.MANAGER", holder.id);

  const listed = await service.listMyAssets(nina);
  const found = await service.findAssets(nina, { query: "00042" });

  expect(listed.assets.map(({ id }) => id)).toEqual([asset.id]);
  expect(found.assets.map(({ id }) => id)).toEqual([asset.id]);
  expect(JSON.stringify(listed)).not.toContain("purchasePrice");
  expect(JSON.stringify(found)).not.toContain("purchasePrice");
  expect(JSON.stringify(listed)).not.toContain("189900");
  expect(JSON.stringify(found)).not.toContain("189900");
});

test("lists nothing when the caller has no employee record", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const nobody = signedIn(orm, { employeeId: null, grants: [] });

  await expect(kit.agentTools.listMyAssets(nobody)).resolves.toEqual({
    assets: [],
    hasMore: false,
    reason: NO_EMPLOYEE,
  });
});

test("returns the first matches in tag order and says when more remain", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee();
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  for (const tag of ["00003", "00001", "00002"]) {
    await kit.addAsset(manager, { name: "Widget", tag });
  }

  const answer = await kit.agentTools.findAssets(await kit.agent("inventory.MANAGER", keeper.id), {
    query: "Widget",
    first: 2,
  });

  expect(answer.hasMore).toBe(true);
  expect(answer.assets.map(({ tag }) => tag)).toEqual(["00001", "00002"]);
});

type Kit = Awaited<ReturnType<typeof inventory>>;

function handTo(
  kit: Kit,
  manager: SecurityContext,
  assetId: string,
  holder: string,
  from?: string,
) {
  return kit.call(manager, "inventory.handOut", {
    assetId,
    holder,
    conditionOut: "GOOD",
    ...(from && { from }),
  });
}

function holderName(person: { id: string; firstName: string; lastName: string }) {
  return { id: person.id, name: `${person.firstName} ${person.lastName}` };
}

function noMatch(query: string): string {
  return `No asset you can see matches "${query}".`;
}

/** Sam holds the priced laptop. Joe holds another. Sam held a key, then gave it back. */
async function samsDesk(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const { manager, sam, laptop, call } = kit;
  const modelId = await noteTheLaptop(orm, kit, laptop.id);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: SINCE,
    conditionOut: "GOOD",
  });
  await heldBySomeoneElse(kit, seed);
  await samHeldEarlier(kit, sam.id);
  return { answer: await listAsSam(kit, sam.id), laptop, samId: sam.id, modelId };
}

async function noteTheLaptop(orm: Orm, kit: Desk, assetId: string): Promise<string> {
  const { manager, records, ports } = kit;
  const modelId = (await ports.readRecordsByIds(manager, "inventory.Asset", [assetId]))[0]!.values
    .model as string;
  await testTransactor(orm)(async (tx) => {
    await records.saveField(manager, tx, {
      recordType: "inventory.Model",
      recordId: modelId,
      field: "supportContact",
      value: "it@example.com",
    });
    await records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: assetId,
      field: "purchasePrice",
      value: { minor: "189900", currency: "GBP" },
    });
  });
  return modelId;
}

async function heldBySomeoneElse(kit: Desk, seed: TestSeed) {
  const other = await seed.employee({ firstName: "Joe", lastName: "Patel" });
  const asset = await kit.addAsset(kit.manager, { name: "Dell XPS 13" });
  await kit.call(kit.manager, "inventory.handOut", {
    assetId: asset.id,
    holder: other.id,
    conditionOut: "GOOD",
  });
}

async function samHeldEarlier(kit: Desk, samId: string) {
  const asset = await kit.addAsset(kit.manager, { name: "Office key" });
  await kit.call(kit.manager, "inventory.handOut", {
    assetId: asset.id,
    holder: samId,
    from: EARLIER,
    conditionOut: "GOOD",
  });
  await kit.call(kit.manager, "inventory.takeBack", {
    assetId: asset.id,
    outcome: "RETURNED",
    until: RETURNED,
    conditionIn: "GOOD",
    location: kit.london.id,
  });
}

async function listAsSam(kit: Desk, samId: string) {
  return kit.agentTools.listMyAssets(await kit.agent("EMPLOYEE", samId));
}
