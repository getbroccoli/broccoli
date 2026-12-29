import {
  connectedToolAgent,
  downloadByLink,
  exampleTest as test,
  expect,
  ITEM_TYPE,
  itemForSam,
  signInEmployee,
  uploadByLink,
} from "#test/support";

const IMPORT_PATH = "/api/record-imports";
const ITEMS_CSV = Buffer.from("Reference,Points\nPump,3\nValve,lots");

test("an agent imports an example file as the web routes do, including one bad row", async ({
  env,
}) => {
  await env.seed.owner();
  const ida = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);
  const sam = await signInEmployee(env, "Sam", ["acme.example.ITEM_OWNER"]);
  const agent = await connectedToolAgent(env, sam.browser);

  const webFileResponse = await ida.browser.post(
    `${IMPORT_PATH}/file?recordType=${ITEM_TYPE}`,
    ITEMS_CSV,
  );
  const webFile = (await webFileResponse.json()) as {
    mapping: Record<string, number>;
    rows: string[][];
    [key: string]: unknown;
  };
  const readResponse = await uploadByLink(
    env,
    agent,
    "run_read",
    {
      operation: "recordImports.readFile",
      values: { recordType: ITEM_TYPE },
      file: { name: "items.csv" },
    },
    ITEMS_CSV,
  );
  const { rows, ...webRead } = webFile;
  expect(await readResponse.json()).toEqual({
    result: { ...webRead, rowCount: rows.length },
  });

  const input = { recordType: ITEM_TYPE, mapping: webFile.mapping, rows };
  const webReview = (await (await ida.browser.post(`${IMPORT_PATH}/review`, input)).json()) as {
    rows: { row: number; problems: { field: string | null; code: string; text: string }[] }[];
    newRecords: unknown[];
  };
  const reviewResponse = await uploadByLink(
    env,
    agent,
    "run_read",
    {
      operation: "recordImports.review",
      values: { recordType: ITEM_TYPE, mapping: webFile.mapping },
      file: { name: "items.csv" },
    },
    ITEMS_CSV,
  );
  const { result: review } = (await reviewResponse.json()) as {
    result: {
      readyCount: number;
      rowsWithProblems: number[];
      problems: { row: number; field: string | null; code: string; text: string }[];
      newRecords: unknown[];
    };
  };
  expect(review.readyCount).toBe(webReview.rows.filter(({ problems }) => !problems.length).length);
  expect(review.rowsWithProblems).toEqual(
    webReview.rows.filter(({ problems }) => problems.length > 0).map(({ row }) => row),
  );
  expect(review.problems).toEqual(
    webReview.rows.flatMap(({ row, problems }) => problems.map((problem) => ({ row, ...problem }))),
  );
  expect(review.newRecords).toEqual(webReview.newRecords);

  const webCreate = (await (await ida.browser.post(`${IMPORT_PATH}/create`, input)).json()) as {
    created: number;
    problems: { row: number; problems: { field: string | null; code: string; text: string }[] }[];
  };
  const createResponse = await uploadByLink(
    env,
    agent,
    "run_write",
    {
      operation: "recordImports.create",
      values: { recordType: ITEM_TYPE, mapping: webFile.mapping },
      file: { name: "items.csv" },
    },
    ITEMS_CSV,
  );
  const { result: created } = (await createResponse.json()) as {
    result: {
      created: number;
      rowsNotCreated: number[];
      problems: { row: number; field: string | null; code: string; text: string }[];
    };
  };
  expect(created.created).toBe(webCreate.created);
  expect(created.created).toBe(1);
  expect(created.rowsNotCreated).toEqual(webCreate.problems.map(({ row }) => row));
  expect(created.rowsNotCreated).toEqual([3]);
  expect(created.problems).toEqual(
    webCreate.problems.flatMap(({ row, problems }) =>
      problems.map((problem) => ({ row, ...problem })),
    ),
  );
});

test("an agent downloads an export as the CSV the web route gives", async ({ env }) => {
  const { ana } = await itemForSam(env);
  const agent = await connectedToolAgent(env, ana.browser);
  const body = { recordType: ITEM_TYPE, fields: ["reference", "status"] };

  const response = await downloadByLink(env, agent, "recordExports.download", body);
  const web = await ana.browser.post("/api/record-exports", body);

  expect(response.status).toBe(200);
  const csv = Buffer.from(await response.arrayBuffer());
  expect(csv).toEqual(Buffer.from(await web.arrayBuffer()));
  expect(csv.toString()).toContain("I-1");
});

test.for([
  ["an unknown field", { missing: 0 }],
  ["a column mapped twice", { reference: 0, points: 0 }],
] as const)(
  "recordImports.review refuses %s as the web route does",
  async ([, mapping], { env }) => {
    await env.seed.owner();
    const ida = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);
    const agent = await connectedToolAgent(env, ida.browser);
    const input = { recordType: ITEM_TYPE, mapping, rows: [["Pump", "3"]] };

    const web = await ida.browser.post(`${IMPORT_PATH}/review`, input);
    expect(web.status).toBe(400);
    expect(await web.json()).toEqual({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "mapping", code: "invalid" }],
    });
    const response = await uploadByLink(
      env,
      agent,
      "run_read",
      {
        operation: "recordImports.review",
        values: { recordType: ITEM_TYPE, mapping },
        file: { name: "items.csv" },
      },
      ITEMS_CSV,
    );
    expect(response.status).toBe(web.status);
    expect(await response.json()).toEqual({
      error: "The input is invalid. mapping: invalid",
      code: "INVALID_INPUT",
    });
  },
);
