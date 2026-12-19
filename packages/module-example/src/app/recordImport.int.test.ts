import type { Decisions } from "@getbroccoli/sdk/ai";
import type { Grant } from "@getbroccoli/sdk/security";

import { expect, INSURED, recordImporter, seedAsset, SERIAL, test } from "#test/support";
import { exampleAssets, exampleItems } from "../db";

const ITEM_TYPE = "acme.example.Item";
const ASSET_TYPE = "acme.example.Asset";
const ITEM_OWNER = "acme.example.ITEM_OWNER";
const ASSET_MANAGER = "acme.example.ASSET_MANAGER";
const COORDINATOR = "acme.example.COORDINATOR";
const READ_PEOPLE: Grant = {
  key: "read-people",
  object: "employee",
  actions: ["read"],
  scope: "all",
};

/** 30 items; row 8 has a status items lack and row 20 points that are no number. */
const THIRTY_ITEMS = [
  "Reference,Status,Points,Cost,Date,Notes",
  ...Array.from({ length: 30 }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    const status = index === 6 ? "Lost" : index % 2 ? "Active" : "Planned";
    const points = index === 18 ? "lots" : String(index);
    return `Item ${n},${status},${points},£12.50,2027-01-${n},Note ${n}`;
  }),
].join("\n");

test("imports a 30-row file by its headers when AI is off: 28 rows ready, 2 with problems, and approving creates the 28", async ({
  orm,
  seed,
}) => {
  const { imports, owner, employeeId } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER");

  const file = await imports.readFile(owner, ITEM_TYPE, bytes(THIRTY_ITEMS));
  const reviewed = await imports.review(owner, ITEM_TYPE, file);
  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(file).toMatchObject({
    mappedBy: "MAPPED_BY_HEADER_NAMES",
    mapping: { reference: 0, status: 1, points: 2, cost: 3, date: 4, notes: 5 },
  });
  expect(file.rows).toHaveLength(30);
  expect(reviewed.rows.filter(({ problems }) => problems.length === 0)).toHaveLength(28);
  expect(reviewed.rows.filter(({ problems }) => problems.length > 0)).toMatchObject([
    { row: 8, problems: [{ field: "status", code: "UNKNOWN_OPTION" }] },
    { row: 20, problems: [{ field: "points", code: "INVALID_NUMBER" }] },
  ]);
  expect(result).toMatchObject({ created: 28, problems: [{ row: 8 }, { row: 20 }] });
  const items = await orm.select().from(exampleItems);
  expect(items).toHaveLength(28);
  expect(items.find(({ reference }) => reference === "Item 02")).toMatchObject({
    status: "active",
    points: 1,
    costMinor: 1250n,
    costCurrency: "GBP",
    date: "2027-01-02",
    notes: "Note 02",
    assigneeId: employeeId,
    shared: "false",
  });
});

test("maps the columns as AI answers, sending headers as they are", async ({ orm, seed }) => {
  const asked: unknown[] = [];
  const ai: Decisions = {
    decide: (state, _questions, options) => {
      asked.push({ state, options });
      return Promise.resolve({
        reference: { choice: "B", confidence: 0.9 },
        points: { choice: "A", confidence: 0.8 },
        status: { choice: "none", confidence: 0.9 },
      } as never);
    },
  };
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER", {
    decisions: ai,
  });

  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Punkte,Kennung\n3,Pump"));

  expect(file).toMatchObject({ mappedBy: "MAPPED_BY_AI", mapping: { reference: 1, points: 0 } });
  expect(asked).toEqual([
    {
      state: { headers: { A: "Punkte", B: "Kennung" }, samples: { A: ["3"], B: ["Pump"] } },
      options: { unmaskedKeys: ["headers"] },
    },
  ]);
});

test("shows the module's refusal on its row and creates the other rows", async ({ orm, seed }) => {
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER");
  const file = await imports.readFile(
    owner,
    ITEM_TYPE,
    bytes("Reference,Points\nPump,1\nPump,2\nValve,2000"),
  );

  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(result).toMatchObject({
    created: 1,
    problems: [
      {
        row: 3,
        problems: [
          { field: "reference", code: "RECORD_REFUSED", text: "Another item has this reference." },
        ],
      },
      {
        row: 4,
        problems: [
          {
            field: "points",
            code: "RECORD_REFUSED",
            text: "Points must be a whole number from 0 to 1000.",
          },
        ],
      },
    ],
  });
});

test("refuses a person whose grants do not let them create items", async ({ orm, seed }) => {
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.COORDINATOR");
  const rows = { mapping: { reference: 0 }, rows: [["Pump"]] };

  await expect(imports.readFile(owner, ITEM_TYPE, bytes("Reference\nPump"))).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(imports.create(owner, ITEM_TYPE, rows)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await orm.select().from(exampleItems)).toEqual([]);
});

test("imports assets with their custom field values", async ({ orm, seed }) => {
  const { imports, owner, ports } = await recordImporter(orm, seed, "acme.example.ASSET_MANAGER");

  const file = await imports.readFile(owner, ASSET_TYPE, bytes("Name,Serial number\nCrane,SN-1"));
  const result = await imports.create(owner, ASSET_TYPE, file);

  expect(file.fields).toEqual(["name", SERIAL.id, INSURED.id]);
  expect(result).toEqual({ created: 1, problems: [] });
  const page = await ports.listRecords(owner, ASSET_TYPE, { fields: ["name", SERIAL.id] });
  expect(page.edges.map(({ node }) => node.values)).toEqual([
    { name: "Crane", [SERIAL.id]: "SN-1" },
  ]);
});

test("leaves custom fields alone when no column holds them", async ({ orm, seed }) => {
  const { imports, owner, ports } = await recordImporter(orm, seed, "acme.example.ASSET_MANAGER");

  const file = await imports.readFile(owner, ASSET_TYPE, bytes("Name\nCrane"));

  expect(await imports.create(owner, ASSET_TYPE, file)).toEqual({ created: 1, problems: [] });
  const page = await ports.listRecords(owner, ASSET_TYPE, { fields: [INSURED.id] });
  expect(page.edges.map(({ node }) => node.values)).toEqual([{ [INSURED.id]: null }]);
});

test("keeps an asset whose custom fields were refused, saying why", async ({ orm, seed }) => {
  const { imports, owner, ports } = await recordImporter(orm, seed, "acme.example.ASSET_MANAGER");
  const serial = "S".repeat(1001);
  const file = await imports.readFile(
    owner,
    ASSET_TYPE,
    bytes(`Name,Serial number\nCrane,${serial}`),
  );

  const { created, problems } = await imports.create(owner, ASSET_TYPE, file);

  expect(created).toBe(1);
  expect(problems.flatMap(({ problems }) => problems)).toMatchObject([
    { field: SERIAL.id, code: "CUSTOM_FIELDS_NOT_SAVED" },
  ]);
  const page = await ports.listRecords(owner, ASSET_TYPE, { fields: ["name", SERIAL.id] });
  expect(page.edges.map(({ node }) => node.values)).toEqual([{ name: "Crane", [SERIAL.id]: null }]);
});

test("shows two unknown assets as new once each, and approving creates them before the items that name them", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const sheet = "Reference,Asset\nItem 1,Drill\nItem 2,Ladder\nItem 3,Drill";

  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));
  const reviewed = await imports.review(owner, ITEM_TYPE, file);
  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(reviewed.newRecords).toEqual([
    { field: "asset", title: "Drill", values: {} },
    { field: "asset", title: "Ladder", values: {} },
  ]);
  expect(reviewed.rows.flatMap(({ problems }) => problems)).toEqual([]);
  expect(result).toEqual({ created: 3, problems: [] });
  const assets = await orm.select().from(exampleAssets);
  expect(assets.map(({ name }) => name).sort()).toEqual(["Drill", "Ladder"]);
  const assetOf = Object.fromEntries(assets.map(({ id, name }) => [id, name]));
  const items = await orm.select().from(exampleItems).orderBy(exampleItems.reference);
  expect(items.map(({ assetId }) => assetOf[assetId!])).toEqual(["Drill", "Ladder", "Drill"]);
});

test("fills an item's asset with the asset whose name the cell holds exactly", async ({
  orm,
  seed,
}) => {
  const pumpId = await seedAsset(orm, { name: "Pump" });
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,Pump"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.rows.map(({ values, problems }) => ({ asset: values.asset, problems }))).toEqual([
    { asset: pumpId, problems: [] },
  ]);
  expect(reviewed.newRecords).toEqual([]);
});

test("reports an asset no name matches when the importer may not create assets", async ({
  orm,
  seed,
}) => {
  await seedAsset(orm, { name: "Pump" });
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, COORDINATOR]);
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,pump"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.newRecords).toEqual([]);
  expect(reviewed.rows[0]!.problems).toEqual([
    { field: "asset", code: "LINKED_RECORD_NOT_FOUND", text: "pump" },
  ]);
});

test("fills an item's coordinator with the person whose work email the cell holds", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee({ email: "sam@example.com" });
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER, { grants: [READ_PEOPLE] });
  const sheet = "Reference,Coordinator\nItem 1,Sam@Example.com\nItem 2,nobody@example.com";
  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));

  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(result).toMatchObject({
    created: 1,
    problems: [{ row: 3, problems: [{ field: "coordinator", code: "PERSON_NOT_FOUND" }] }],
  });
  const [item] = await orm.select().from(exampleItems);
  expect(item!.coordinatorId).toBe(sam.id);
});

test("finds nobody by work email for a person who may not read people", async ({ orm, seed }) => {
  await seed.employee({ email: "sam@example.com" });
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER);
  const file = await imports.readFile(
    owner,
    ITEM_TYPE,
    bytes("Reference,Coordinator\nItem 1,sam@example.com"),
  );

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.rows[0]!.problems).toMatchObject([
    { field: "coordinator", code: "PERSON_NOT_FOUND" },
  ]);
});

test("leaves out the items whose new asset the module refuses, saying why", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const long = "A".repeat(101);
  const sheet = `Reference,Asset\nItem 1,${long}\nItem 2,${long}\nItem 3,Drill`;
  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));

  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(result.created).toBe(1);
  expect(result.problems.map(({ row, problems }) => ({ row, problems }))).toMatchObject([
    { row: 2, problems: [{ field: "asset", code: "RECORD_REFUSED" }] },
    { row: 3, problems: [{ field: "asset", code: "RECORD_REFUSED" }] },
  ]);
  const assets = await orm.select().from(exampleAssets);
  expect(assets.map(({ name }) => name)).toEqual(["Drill"]);
});

test("refuses a mapping with two fields on one column or a field the import lacks", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER");
  const rows = [["Pump", "Note"]];
  const mappings: Record<string, number>[] = [
    { reference: 0, notes: 0 },
    { reference: 0, assigneeId: 1 },
  ];

  for (const mapping of mappings) {
    await expect(imports.review(owner, ITEM_TYPE, { mapping, rows })).rejects.toMatchObject({
      fieldErrors: [{ field: "mapping", code: "invalid" }],
    });
  }
});

test("refuses a file that is not a spreadsheet", async ({ orm, seed }) => {
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER");

  await expect(imports.readFile(owner, ITEM_TYPE, bytes("Reference"))).rejects.toMatchObject({
    fieldErrors: [{ field: "file", code: "empty" }],
  });
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
