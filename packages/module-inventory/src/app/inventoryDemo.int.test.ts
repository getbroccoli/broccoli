import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { PortRecord } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createLogger,
  createRecordHistoryReaderService,
  expect,
  inventory,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { SEEDED_CATEGORIES } from "../domain";
import { inventoryDemo } from "./inventoryDemo";
import { inventoryReset } from "./inventoryReset";

const TODAY = todayInLondon();

const ROSTER = [
  ["Oliver", "Bennett", "London"],
  ["Priya", "Shah", "Manchester"],
  ["James", "Whitfield", "Remote"],
  ["Daniel", "Okafor", "London"],
  ["Sophie", "Turner", "London"],
  ["Arjun", "Patel", "London"],
  ["Hannah", "Moss", "Manchester"],
  ["Wei", "Chen", "London"],
  ["Tom", "Hughes", "London"],
  ["Emily", "Clarke", "Manchester"],
  ["Lewis", "Grant", "London"],
  ["Jack", "Robinson", "London"],
  ["Charlotte", "Evans", "Manchester"],
  ["Ravi", "Kumar", "London"],
  ["Isla", "Murray", "London"],
] as const;

test("writes nothing when the company has no people", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  await fill(kit, []);

  expect(await listed(kit, SYSTEM, "inventory.Asset")).toEqual([]);
  expect(await listed(kit, SYSTEM, "inventory.Model")).toEqual([]);
});

test("fills models and assets, some handed out", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const people = await demoPeople(seed);
  const oliver = people[0]!;
  await fill(kit, people);
  const assets = await listed(kit, SYSTEM, "inventory.Asset", "tag");
  const models = await listed(kit, SYSTEM, "inventory.Model");
  const open = await listed(kit, SYSTEM, "inventory.Holding");

  expect(models).toHaveLength(8);
  expect(assets.map((asset) => asset.values.tag)).toEqual(numberedTags(30));
  expect(assets.map((asset) => asset.values.serialNumber)).toEqual(demoSerials(30));
  expect(assigned(assets).every((asset) => asset.values.location === null)).toBe(true);
  expect(open.every((holding) => holding.values.until === null)).toBe(true);
  expect(open.map((holding) => holding.values.asset).sort()).toEqual(
    assigned(assets)
      .map((asset) => asset.id)
      .sort(),
  );
  expect(withStatus(assets, "IN_STOCK")).toHaveLength(9);
  expect(withStatus(assets, "IN_REPAIR")).toHaveLength(1);
  expect(heldBy(assets, oliver.id).map((asset) => String(asset.values.title))).toEqual([
    expect.stringContaining("MacBook Pro 14"),
    expect.stringContaining("iPhone 15"),
  ]);
  expect(assets.filter((asset) => beforeToday(asset.values.returnBy))).toHaveLength(1);
  expect(await placeNames(kit, assets)).toEqual(["London", "Manchester"]);
  expect(titled(assets, "MacBook Pro 14")!.values.purchasePrice).toEqual({
    minor: "189900",
    currency: "GBP",
  });
  expect(titled(assets, "Ergonomic office chair")!.values.purchasePrice).toBeNull();
  expect(titled(assets, "MacBook Pro 14")!.values.supportContact).toBe("it@example.com");
  expect(titled(assets, "MacBook Pro 14")!.values["inventory.operatingSystem"] ?? null).toBeNull();
  expect(kit.flow.queuedJobs).toEqual([]);
  expect(kit.flow.mail.messages).toEqual([]);
});

test("reset clears inventory and the next fill starts again at 00001", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const people = await demoPeople(seed);
  await fill(kit, people);
  const laptop = (await listed(kit, SYSTEM, "inventory.Asset")).find(
    (asset) => asset.values.holder === people[0]!.id,
  )!;
  const history = createRecordHistoryReaderService(orm, kit.registry);
  const before = await history.readHistory(SYSTEM, "inventory.Asset", laptop.id, {});

  expect(before.edges.map(({ node }) => node.operation)).toContain("CREATED");
  expect(before.edges.map(({ node }) => node.reason)).toContain("Handed out to Oliver Bennett");

  await kit.transact((tx) => inventoryReset(kit.records).reset(SYSTEM, tx));
  const after = await history.readHistory(SYSTEM, "inventory.Asset", laptop.id, {});
  const categories = await listed(kit, SYSTEM, "inventory.Category");

  expect(after.edges).toEqual([]);
  expect(await listed(kit, SYSTEM, "inventory.Asset")).toEqual([]);
  expect(await listed(kit, SYSTEM, "inventory.Model")).toEqual([]);
  expect(await listed(kit, SYSTEM, "inventory.Holding")).toEqual([]);
  expect(categories.map((category) => category.values.name).sort()).toEqual(
    SEEDED_CATEGORIES.map(({ name }) => name).sort(),
  );

  await fill(kit, people);
  const again = await listed(kit, SYSTEM, "inventory.Asset", "tag");
  expect(again).toHaveLength(30);
  expect(again[0]!.values.tag).toBe("00001");
});

type Kit = Awaited<ReturnType<typeof inventory>>;

async function demoPeople(seed: TestSeed): Promise<Employee[]> {
  const places = new Map<string, string>();
  for (const name of ["London", "Manchester", "Remote"]) {
    places.set(name, (await seed.location(name)).id);
  }
  const people = [];
  for (const [firstName, lastName, place] of ROSTER) {
    people.push(
      await seed.employee({
        firstName,
        lastName,
        email: `${firstName}.${lastName}@example.com`.toLowerCase(),
        locationId: places.get(place),
      }),
    );
  }
  return people;
}

async function fill(kit: Kit, people: readonly Employee[]) {
  const demo = inventoryDemo({
    records: kit.records,
    employees: kit.employees,
    logger: createLogger("silent"),
  });
  await kit.transact((tx) => demo.fill(SYSTEM, tx, people));
}

async function listed(
  kit: Kit,
  ctx: SecurityContext,
  recordType: "inventory.Asset" | "inventory.Model" | "inventory.Holding" | "inventory.Category",
  order?: string,
): Promise<PortRecord[]> {
  const page = await kit.ports.listRecords(ctx, recordType, {
    ...(order && { order: { field: order, direction: "ASC" as const } }),
    first: 100,
  });
  return page.edges.map(({ node }) => node);
}

function assigned(assets: readonly PortRecord[]): PortRecord[] {
  return withStatus(assets, "ASSIGNED");
}

function withStatus(assets: readonly PortRecord[], status: string): PortRecord[] {
  return assets.filter((asset) => asset.values.status === status);
}

function heldBy(assets: readonly PortRecord[], holder: string): PortRecord[] {
  return assets.filter((asset) => asset.values.holder === holder);
}

function beforeToday(value: unknown): boolean {
  return typeof value === "string" && value < TODAY;
}

async function placeNames(kit: Kit, assets: readonly PortRecord[]): Promise<string[]> {
  const stock = [...withStatus(assets, "IN_STOCK"), ...withStatus(assets, "IN_REPAIR")];
  const ids = stock.flatMap((asset) =>
    typeof asset.values.location === "string" ? [asset.values.location] : [],
  );
  const places = await kit.employees.readLocations(SYSTEM, [...new Set(ids)]);
  return [...new Set([...places.values()].map(({ name }) => name))].sort();
}

function titled(assets: readonly PortRecord[], name: string): PortRecord | undefined {
  return assets.find((asset) => String(asset.values.title).startsWith(`${name} ·`));
}

function numberedTags(count: number): string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1).padStart(5, "0"));
}

function demoSerials(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `DEMO-${String(index + 1).padStart(4, "0")}`);
}
