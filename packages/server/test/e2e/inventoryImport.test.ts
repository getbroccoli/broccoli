import { expect, signInEmployee, test } from "#test/support";

const ASSET_TYPE = "inventory.Asset";
const FILE_PATH = `/api/record-imports/file?recordType=${ASSET_TYPE}`;

test("an inventory manager imports an asset from a CSV file", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const sheet = "Model,Tag,Model category\nMacBook Pro 14,LAP-1,Electronic device";

  const read = await browser.post(FILE_PATH, Buffer.from(sheet));
  const file = (await read.json()) as { mapping: object; rows: string[][] };
  const body = { recordType: ASSET_TYPE, mapping: file.mapping, rows: file.rows };
  const review = await browser.post("/api/record-imports/review", body);
  const create = await browser.post("/api/record-imports/create", body);
  const listed = await browser.graphql(
    '{ records(recordType: "inventory.Asset") { edges { node { id title } } } }',
  );

  expect(read.status).toBe(200);
  expect(review.status).toBe(200);
  expect(await review.json()).toMatchObject({
    newRecords: [{ field: "model", title: "MacBook Pro 14" }],
  });
  expect(create.status).toBe(200);
  expect(await create.json()).toMatchObject({ created: 1, problems: [] });
  expect(await listed.json()).toMatchObject({
    data: {
      records: { edges: [{ node: { title: "MacBook Pro 14 · LAP-1" } }] },
    },
  });
});

test("an employee without the inventory profile cannot import assets", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.post(FILE_PATH, Buffer.from("Model\nLaptop"));

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: "FORBIDDEN", fieldErrors: [] });
});
