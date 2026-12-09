import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sql } from "@getbroccoli/sdk/db";

import { databaseFor, expect, exampleTest, signInEmployee, test } from "#test/support";

exampleTest(
  "stores the signed-out visitor's request and links the run to their token",
  async ({ env }) => {
    const opened = await openForm(env.url);
    const sent = await sendForm(env.url, opened);
    expect(sent.status).toBe(200);
    const db = databaseFor(env);
    const requests = await db.execute<{ id: string }>(
      sql`select id,name,email,details from example_requests`,
    );
    expect(requests.rows).toMatchObject([{ id: expect.any(String) as unknown, ...request }]);
    const visitorId = createHash("sha256").update(opened.visitorToken).digest("base64url");
    const runs = await db.execute(sql`
      select id from process_runs where started_by_public_visitor_id = ${visitorId}
    `);
    expect(runs.rows).toEqual([{ id: opened.screenRun.id }]);
  },
);

exampleTest("refuses a second answer to the same visit and leaves one request", async ({ env }) => {
  const opened = await openForm(env.url);
  expect((await sendForm(env.url, opened)).status).toBe(200);
  const again = await sendForm(env.url, opened);
  expect(again.status).toBe(404);
  expect(await again.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  const requests = await databaseFor(env).execute(
    sql`select count(*)::int as count from example_requests`,
  );
  expect(requests.rows).toEqual([{ count: 1 }]);
});

exampleTest("lists Items and hides the public request in an employee's menu", async ({ env }) => {
  await env.seed.owner();
  const employee = await signInEmployee(env, "Jo");
  const response = await employee.browser.graphql("{ manualProcesses { id } }");
  const body = (await response.json()) as { data: { manualProcesses: { id: string }[] } };
  const ids = body.data.manualProcesses.map((process) => process.id);
  expect(ids).toContain("acme.example/items");
  expect(ids).not.toContain("acme.example/request");
});

test("returns not found when the example module is absent", async ({ env }) => {
  const response = await post(env.url + startPath, {});
  expect(response.status).toBe(404);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(await response.json()).toMatchObject({
    error: { code: "NOT_FOUND", message: "There is no such process." },
  });
});

exampleTest(
  "serves the public form with the example module's allowed framing origin",
  async ({ env }) => {
    await env.restart({ webDir });
    const response = await fetch(env.url + "/f/acme.example/request");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toBe(
      "frame-ancestors https://acme.example",
    );
  },
);

exampleTest("leaves the Items page free of the public framing policy", async ({ env }) => {
  await env.restart({ webDir });
  const response = await fetch(env.url + "/apps/acme.example/items");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-security-policy")).toBeNull();
});

const startPath = "/api/public-processes/acme.example/request/screen-runs";
const webDir = fileURLToPath(new URL("../../../web/", import.meta.url));
const request = { name: "Jo", email: "jo@example.com", details: "More supplies" };

interface OpenedForm {
  visitorToken: string;
  screenRun: { id: string; page: { visit: number; stepKey: string } };
}

async function openForm(url: string) {
  const response = await post(url + startPath, {});
  expect(response.status).toBe(201);
  const opened = (await response.json()) as OpenedForm;
  expect(opened).toMatchObject({
    visitorToken: expect.stringMatching(/.+/) as unknown,
    screenRun: {
      id: expect.any(String) as unknown,
      page: { stepKey: "request", title: "Send a request", visit: 1 },
    },
  });
  return opened;
}

function sendForm(url: string, { screenRun, visitorToken }: OpenedForm) {
  return post(`${url}${startPath}/${screenRun.id}/results`, {
    visitorToken,
    visit: screenRun.page.visit,
    result: "send",
    state: { request },
    website: "",
  });
}

function post(url: string, body: unknown) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
