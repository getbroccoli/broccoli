import {
  createRecordHistoryReaderService,
  expect,
  handOut,
  inventory,
  test,
  testTransactor,
} from "#test/support";

const PRICE = { minor: "189900", currency: "GBP" };

test("shows the purchase price to a manager, and hides it from the holder", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports, records, registry } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const employee = await as("EMPLOYEE", holder.id);
  const asset = await addAsset(manager, { name: "MacBook Pro" });
  await testTransactor(orm)((tx) =>
    records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: asset.id,
      field: "purchasePrice",
      value: PRICE,
    }),
  );
  await handOut(orm, asset.id, holder.id);
  const history = createRecordHistoryReaderService(orm, registry);

  const [managerRow] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  const [holderRow] = await ports.readRecordsByIds(employee, "inventory.Asset", [asset.id]);
  const holderList = await ports.listRecords(employee, "inventory.Asset", {});
  const lines = (await history.readHistory(manager, "inventory.Asset", asset.id, {})).edges.map(
    ({ node }) => node,
  );
  const [managerLine] = await history.hideOutOfScopeReferences(manager, lines);
  const [holderLine] = await history.hideOutOfScopeReferences(employee, lines);

  expect(managerRow!.values.purchasePrice).toEqual(PRICE);
  expect(managerLine!.changes).toMatchObject([{ field: "purchasePrice", newLabel: "£1,899.00" }]);
  expect(holderRow!.values.purchasePrice).toBeNull();
  expect(holderList.edges.map(({ node }) => node.values.purchasePrice)).toEqual([null]);
  expect(holderLine!.changes).toMatchObject([
    { field: "purchasePrice", newValue: null, newLabel: null },
  ]);
});

test("exports purchase prices to a manager and empty cells to everyone else", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const asset = await addAsset(manager, { tag: "00042", purchasePrice: PRICE });
  await handOut(orm, asset.id, holder.id);
  const fields = ["tag", "purchasePrice"];

  const managerCsv = await ports.exportRecords(manager, "inventory.Asset", { fields });
  const holderCsv = await ports.exportRecords(await as("EMPLOYEE", holder.id), "inventory.Asset", {
    fields,
  });

  expect(managerCsv.text).toContain("00042");
  expect(managerCsv.text).toContain("1899");
  expect(holderCsv.text.trim().split(/\r?\n/).slice(1)).toEqual(["00042,,"]);
});

test("an employee lists and reads only the assets they hold, never the stock", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const employee = await as("EMPLOYEE", holder.id);
  const stock = await addAsset(manager, { name: "Spare phone" });
  const theirs = await addAsset(manager, { name: "Phone" });
  const someoneElses = await addAsset(manager, { name: "Van" });
  await handOut(orm, theirs.id, holder.id);
  await handOut(orm, someoneElses.id, (await seed.employee()).id);

  const page = await ports.listRecords(employee, "inventory.Asset", {});
  const read = await ports.readRecordsByIds(employee, "inventory.Asset", [
    stock.id,
    theirs.id,
    someoneElses.id,
  ]);

  expect(page.edges.map(({ node }) => node.id)).toEqual([theirs.id]);
  expect(await page.totalCount()).toBe(1);
  expect(read.map(({ id }) => id)).toEqual([theirs.id]);
});

test("groups by status count every asset for a manager, and only held ones for an employee", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const employee = await as("EMPLOYEE", holder.id);
  const theirs = await addAsset(manager, { name: "Phone" });
  await addAsset(manager, { name: "Spare phone" });
  await handOut(orm, theirs.id, holder.id);

  const byStatus = { field: "status" };
  const managerGroups = await ports.groupRecords(manager, "inventory.Asset", byStatus);
  const employeeGroups = await ports.groupRecords(employee, "inventory.Asset", byStatus);

  expect(managerGroups).toMatchObject([
    { value: "IN_STOCK", count: 1 },
    { value: "ASSIGNED", count: 1 },
  ]);
  expect(employeeGroups).toMatchObject([{ value: "ASSIGNED", count: 1 }]);
});
