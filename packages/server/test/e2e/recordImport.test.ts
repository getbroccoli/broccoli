import {
  createBrowser,
  exampleTest as test,
  expect,
  ITEM_TYPE,
  signInEmployee,
} from "#test/support";

const IMPORT_PATH = "/api/record-imports";
const FILE_PATH = `${IMPORT_PATH}/file?recordType=${ITEM_TYPE}`;

test("an item owner reads, reviews and creates items from a CSV file", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);

  const read = await browser.post(FILE_PATH, Buffer.from("Reference,Points\nPump,3\nValve,lots"));
  const file = (await read.json()) as { mapping: object; rows: string[][] };
  const body = { recordType: ITEM_TYPE, mapping: file.mapping, rows: file.rows };
  const review = await browser.post(`${IMPORT_PATH}/review`, body);
  const create = await browser.post(`${IMPORT_PATH}/create`, body);

  expect(read.status).toBe(200);
  expect(read.headers.get("cache-control")).toBe("no-store");
  expect(file).toMatchObject({
    mapping: { reference: 0, points: 1 },
    rows: file.rows,
    labels: { reference: "Reference", asset: "Asset" },
  });
  expect(review.status).toBe(200);
  expect(await review.json()).toMatchObject({
    rows: [
      { row: 2, problems: [] },
      { row: 3, problems: [{ field: "points", code: "INVALID_NUMBER", text: "lots" }] },
    ],
  });
  expect(create.status).toBe(200);
  expect(await create.json()).toMatchObject({ created: 1, problems: [{ row: 3 }] });
});

test("names each missing asset once and matches a coordinator by work email", async ({ env }) => {
  await env.seed.owner();
  const sam = await env.seed.employee({ firstName: "Sam", email: "sam@example.com" });
  const { browser } = await signInEmployee(env, "Ida", [
    "acme.example.ITEM_OWNER",
    "acme.example.ASSET_MANAGER",
  ]);
  const sheet =
    "Reference,Asset,Coordinator\nPump,Crane,Sam@example.com\nValve,Crane,sam@example.com";

  const read = await browser.post(FILE_PATH, Buffer.from(sheet));
  const file = (await read.json()) as { mapping: object; rows: string[][] };
  const review = await browser.post(`${IMPORT_PATH}/review`, {
    recordType: ITEM_TYPE,
    mapping: file.mapping,
    rows: file.rows,
  });

  expect(await review.json()).toMatchObject({
    rows: [
      { row: 2, values: { coordinator: sam.id }, problems: [] },
      { row: 3, values: { coordinator: sam.id }, problems: [] },
    ],
    newRecords: [{ field: "asset", title: "Crane", values: {} }],
  });
});

test("reads an amount with the currency column an export writes beside it", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);
  const sheet = "Reference,Cost,Cost currency\nPump,12.50,GBP\nValve,12.50,EUR";

  const read = await browser.post(FILE_PATH, Buffer.from(sheet));
  const file = (await read.json()) as { mapping: object; rows: string[][] };
  const review = await browser.post(`${IMPORT_PATH}/review`, {
    recordType: ITEM_TYPE,
    mapping: file.mapping,
    rows: file.rows,
  });

  expect(file.mapping).toEqual({ reference: 0, cost: 1, "cost.currency": 2 });
  expect(await review.json()).toMatchObject({
    rows: [
      { row: 2, values: { cost: { minor: "1250", currency: "GBP" } }, problems: [] },
      { row: 3, problems: [{ field: "cost", code: "INVALID_CURRENCY", text: "12.50 EUR" }] },
    ],
  });
});

test("refuses a file sent without a browser session", async ({ env }) => {
  const response = await createBrowser(env.url).post(FILE_PATH, Buffer.from("Reference\nPump"));

  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ code: "UNAUTHENTICATED", fieldErrors: [] });
});

test("refuses an employee who may not create items", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.post(FILE_PATH, Buffer.from("Reference\nPump"));

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: "FORBIDDEN", fieldErrors: [] });
});

test("refuses rows that do not fit the import", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);

  const response = await browser.post(`${IMPORT_PATH}/create`, {
    recordType: ITEM_TYPE,
    mapping: { reference: -1 },
    rows: [["Pump"]],
  });

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "body", code: "invalid" }],
  });
});

test("refuses a file larger than 5 MiB", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);

  const response = await browser.post(FILE_PATH, Buffer.alloc(5 * 1024 * 1024 + 1, "a"));

  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ code: "TOO_LARGE" });
});

test("refuses rows sent back larger than 16 MiB as too large", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);

  const response = await browser.post(`${IMPORT_PATH}/review`, {
    recordType: ITEM_TYPE,
    mapping: { reference: 0 },
    rows: [["x".repeat(16 * 1024 * 1024)]],
  });

  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ code: "TOO_LARGE" });
});
