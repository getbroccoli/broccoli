import type { Orm } from "@getbroccoli/sdk/db";
import type { TestSeed } from "@getbroccoli/api/testing";

import {
  createRecordHistoryReaderService,
  expect,
  laptopForSam,
  recordAttachmentService,
  test,
} from "#test/support";

const ASSET = "inventory.Asset";
const TEXT = Buffer.from("Repair note");

/** The laptop with a file from an earlier holder's time and one from Sam's, who holds it now. */
async function laptopWithFiles(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const { call, manager, sam, laptop, as } = kit;
  const files = recordAttachmentService(orm, kit.registry);
  const attach = (name: string) =>
    files.add(manager, { recordType: ASSET, recordId: laptop.id, name, bytes: TEXT });
  const handOutTo = (holder: string) =>
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder,
      from: "2026-01-05",
      conditionOut: "GOOD",
    });
  const omar = await seed.employee({ firstName: "Omar", lastName: "Khan" });
  await handOutTo(omar.id);
  const old = await attach("omar-damage.txt");
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    until: "2026-01-05",
    conditionIn: "GOOD",
  });
  await handOutTo(sam.id);
  const recent = await attach("sam-agreement.txt");
  return { ...kit, files, old, recent, holder: await as("EMPLOYEE", sam.id) };
}

test("a holder lists and opens only the files added since they got the asset", async ({
  orm,
  seed,
}) => {
  const { files, holder, laptop, old, recent } = await laptopWithFiles(orm, seed);

  const page = await files.list(holder, ASSET, laptop.id, {});
  const byIds = await files.readByIds(holder, ASSET, laptop.id, [old.id, recent.id]);
  const many = await files.listMany(holder, ASSET, [laptop.id]);

  expect(page.edges.map(({ node }) => node.name)).toEqual(["sam-agreement.txt"]);
  expect(byIds.map(({ name }) => name)).toEqual(["sam-agreement.txt"]);
  expect(many.get(laptop.id)!.map(({ name }) => name)).toEqual(["sam-agreement.txt"]);
  expect(await files.readDownload(holder, old.id)).toBeNull();
  expect(await files.readDownload(holder, recent.id)).toMatchObject({ content: TEXT });
});

test("the holder's manager sees the same files as the holder", async ({ orm, seed }) => {
  const { as, files, laptop, old, recent, sam } = await laptopWithFiles(orm, seed);
  const mia = await seed.employee({ firstName: "Mia", lastName: "Jones" });
  await seed.manager(sam.id, mia.id);
  const lineManager = await as("EMPLOYEE", mia.id);

  const page = await files.list(lineManager, ASSET, laptop.id, {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([recent.id]);
  expect(await files.readDownload(lineManager, old.id)).toBeNull();
});

test("an inventory manager sees and opens every file", async ({ orm, seed }) => {
  const { files, manager, laptop, old, recent } = await laptopWithFiles(orm, seed);

  const page = await files.list(manager, ASSET, laptop.id, {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([old.id, recent.id]);
  expect(await files.readDownload(manager, old.id)).toMatchObject({ content: TEXT });
});

test("history tells the holder no file names", async ({ orm, seed }) => {
  const { holder, laptop, manager, registry } = await laptopWithFiles(orm, seed);
  const history = createRecordHistoryReaderService(orm, registry);
  const lines = (await history.readHistory(manager, ASSET, laptop.id, {})).edges.map(
    ({ node }) => node,
  );

  const shown = await history.hideOutOfScopeReferences(holder, lines);

  expect(JSON.stringify(lines)).toContain("omar-damage.txt");
  expect(JSON.stringify(shown)).not.toContain("omar-damage.txt");
});
