import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";

import { expect, inventory, test } from "#test/support";
import { inventoryAssets, inventoryHoldings } from "../db";
import { CATEGORY } from "../domain";

const ASSET_TYPE = "inventory.Asset";
const TOMORROW = addDays(todayInLondon(), 1);
const SINCE = "2026-03-01";
const RETURN_BY = "2026-06-01";

test("reports a holder email that matches nobody, in review", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Holder\nLaptop,nobody@example.com";

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);

  expect(reviewed.rows[0]!.problems).toEqual([
    { field: "holder", code: "PERSON_NOT_FOUND", text: "nobody@example.com" },
  ]);
});

test("refuses a row that hands an asset to the importer and writes nothing for it", async ({
  orm,
  seed,
}) => {
  const { call, imports, as } = await inventory(orm, seed);
  const ina = await seed.employee({
    firstName: "Ina",
    lastName: "Manager",
    email: "ina@example.com",
  });
  const sam = await seed.employee({
    firstName: "Sam",
    lastName: "Carter",
    email: "sam@example.com",
  });
  const manager = await as("inventory.MANAGER", ina.id);
  await call(manager, "inventory.addModel", { name: "Laptop", category: CATEGORY.OTHER });
  const sheet = "Model,Holder\nLaptop,ina@example.com\nLaptop,sam@example.com";

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 1,
    problems: [
      {
        row: 2,
        problems: [
          {
            field: "holder",
            code: "RECORD_REFUSED",
            text: "You can't hand an asset to yourself.",
          },
        ],
      },
    ],
  });
  const assets = await orm.select().from(inventoryAssets);
  expect(assets).toEqual([expect.objectContaining({ holderId: sam.id, status: "ASSIGNED" })]);
  expect(await orm.select().from(inventoryHoldings)).toHaveLength(1);
});

test("refuses a row that names a holder and a location", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await seed.employee({ email: "sam@example.com" });
  await seed.location("London office");
  const sheet = "Model,Holder,Location\nLaptop,sam@example.com,London office";

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 0,
    problems: [
      {
        row: 2,
        problems: [
          {
            field: "location",
            code: "RECORD_REFUSED",
            text: "An asset with a holder has no location: leave one empty.",
          },
        ],
      },
    ],
  });
  expect(await orm.select().from(inventoryAssets)).toEqual([]);
});

test("refuses a since date on a row with no holder", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Since\nLaptop,2026-01-01";

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 0,
    problems: [
      {
        row: 2,
        problems: [
          {
            field: "holderSince",
            code: "RECORD_REFUSED",
            text: "Only an asset with a holder has this date.",
          },
        ],
      },
    ],
  });
  expect(await orm.select().from(inventoryAssets)).toEqual([]);
});

test("refuses a return-by date on a row with no holder", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Return by\nLaptop,2026-06-01";

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 0,
    problems: [
      {
        row: 2,
        problems: [
          {
            field: "returnBy",
            code: "RECORD_REFUSED",
            text: "Only an asset with a holder has this date.",
          },
        ],
      },
    ],
  });
  expect(await orm.select().from(inventoryAssets)).toEqual([]);
});

test("refuses a since date after today and keeps the counter for the next row", async ({
  orm,
  seed,
}) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await seed.employee({ email: "sam@example.com" });
  const sheet = `Model,Holder,Since\nLaptop,sam@example.com,${TOMORROW}\nPhone,,`;

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 1,
    problems: [
      {
        row: 2,
        problems: [
          { field: "holderSince", code: "RECORD_REFUSED", text: "Pick today or an earlier day." },
        ],
      },
    ],
  });
  const assets = await orm.select().from(inventoryAssets);
  expect(assets).toEqual([
    expect.objectContaining({ tag: "00001", status: "IN_STOCK", holderId: null }),
  ]);
  expect(await orm.select().from(inventoryHoldings)).toEqual([]);
});

test("copies since and return by onto the asset and its holding", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sam = await seed.employee({
    firstName: "Sam",
    lastName: "Carter",
    email: "sam@example.com",
  });
  const sheet = `Model,Holder,Since,Return by\nLaptop,sam@example.com,${SINCE},${RETURN_BY}`;

  await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  const [asset] = await orm.select().from(inventoryAssets);
  expect(asset).toMatchObject({
    holderId: sam.id,
    holderSince: SINCE,
    returnBy: RETURN_BY,
    status: "ASSIGNED",
    locationId: null,
  });
  const [holding] = await orm.select().from(inventoryHoldings);
  expect(holding).toMatchObject({
    from: SINCE,
    returnBy: RETURN_BY,
    until: null,
    employeeId: sam.id,
  });
});

test("adds an overdue loan whose Since is empty", async ({ orm, seed }) => {
  const { call, imports, as } = await inventory(orm, seed);
  await seed.employee({ firstName: "Sam", lastName: "Carter", email: "sam@example.com" });
  const manager = await as("inventory.MANAGER");
  await call(manager, "inventory.addModel", { name: "Laptop", category: CATEGORY.OTHER });
  const sheet = `Model,Holder,Return by\nLaptop,sam@example.com,${RETURN_BY}`;

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));

  expect(await imports.create(manager, ASSET_TYPE, file)).toMatchObject({
    created: 1,
    problems: [],
  });
  expect(await orm.select().from(inventoryHoldings)).toEqual([
    expect.objectContaining({ from: todayInLondon(), returnBy: RETURN_BY }),
  ]);
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

test("the review shows what handing out would refuse", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const ina = await seed.employee({ email: "ina@example.com" });
  await seed.employee({ email: "sam@example.com" });
  await seed.location("London office");
  const manager = await as("inventory.MANAGER", ina.id);
  const sheet = [
    "Model,Holder,Since,Return by,Location",
    "Laptop,ina@example.com,,,",
    "Laptop,sam@example.com,2999-01-01,,",
    "Laptop,sam@example.com,2026-02-01,2026-01-01,",
    "Laptop,sam@example.com,,,London office",
    "Laptop,,2026-02-01,,",
    "Laptop,sam@example.com,2026-02-01,,",
  ].join("\n");

  const reviewed = await imports.review(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(reviewed.rows.map(({ problems }) => problems.map(({ field }) => field))).toEqual([
    ["holder"],
    ["holderSince"],
    ["returnBy"],
    ["location"],
    ["holderSince"],
    [],
  ]);
});
