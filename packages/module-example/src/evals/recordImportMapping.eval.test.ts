import { expect, recordImporter, startLiveDecisions, test } from "#test/support";

/**
 * Item headers no name match finds, written by hand: each column's field, and the internal id
 * column no item field holds is left out.
 */
const FILE = [
  "Ref no.,Internal ID,Item state,Score,Purchase price,When,Comments",
  "INV-0042,8812,Active,3,£12.50,2027-01-04,Front desk",
  "INV-0043,8813,Planned,5,£40.00,2027-01-05,",
  "INV-0044,8814,Done,1,£7.99,2027-01-06,Needs a label",
].join("\n");

test("maps item columns whose headers name the fields in other words", async ({
  orm,
  seed,
  onTestFinished,
}) => {
  const model = await startLiveDecisions();
  onTestFinished(async () => {
    console.info(`Request\n${JSON.stringify(model.requests(), null, 2)}`);
    console.info(`Model cost: $${model.cost().toFixed(5)}`);
    await model.stop();
  });
  const { imports, owner } = await recordImporter(orm, seed, "acme.example.ITEM_OWNER", {
    decisions: model.decisions,
  });

  const file = await imports.readFile(owner, "acme.example.Item", new TextEncoder().encode(FILE));

  expect(file.mappedBy).toBe("MAPPED_BY_AI");
  expect(file.mapping).toEqual({
    reference: 0,
    status: 2,
    points: 3,
    cost: 4,
    date: 5,
    notes: 6,
  });
});
