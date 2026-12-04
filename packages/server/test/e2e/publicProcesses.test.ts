import { fileURLToPath } from "node:url";
import { sql } from "@broccoli/sdk/db";

import { databaseFor, expect, fleetTest, signInEmployee, test } from "#test/support";

fleetTest(
  "stores one signed-out visitor's service request with its action visit as cause",
  async ({ env }) => {
    const opened = await openForm(env.url);
    const sent = await sendForm(env.url, opened);
    expect(sent.status).toBe(200);
    expect(await sent.json()).toMatchObject({
      screenRun: null,
      endedScreenRunId: opened.screenRun.id,
    });

    const db = databaseFor(env);
    const requests = await db.execute<{ id: string }>(
      sql`select id,name,email,details from fleet_service_requests`,
    );
    expect(requests.rows).toMatchObject([{ id: expect.any(String) as unknown, ...request }]);
    const runs = await db.execute<{ started_by_public_visitor_id: string }>(sql`
    select id,start_cause,status,started_by_user_id,started_by_public_visitor_id from process_runs
  `);
    expect(runs.rows).toMatchObject([
      {
        id: opened.screenRun.id,
        start_cause: "started_by_public_visitor",
        status: "finished",
        started_by_user_id: null,
        started_by_public_visitor_id: expect.stringMatching(/.+/) as unknown,
      },
    ]);
    const visitorId = runs.rows[0]!.started_by_public_visitor_id;
    expect(visitorId).not.toBe(opened.visitorToken);
    const history = await db.execute(sql`
    select operation,author_kind,author_id,cause_kind,cause_ref from record_history
    where record_type = 'acme.fleet.ServiceRequest' and record_id = ${requests.rows[0]!.id}
  `);
    expect(history.rows).toEqual([
      {
        operation: "created",
        author_kind: "public_visitor",
        author_id: visitorId,
        cause_kind: "process_run_step",
        cause_ref: `${opened.screenRun.id}/2`,
      },
    ]);
  },
);

fleetTest("refuses a second answer to the same visit and leaves one request", async ({ env }) => {
  const opened = await openForm(env.url);
  expect((await sendForm(env.url, opened)).status).toBe(200);
  const again = await sendForm(env.url, opened);
  expect(again.status).toBe(404);
  expect(await again.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  const requests = await databaseFor(env).execute(
    sql`select count(*)::int as count from fleet_service_requests`,
  );
  expect(requests.rows).toEqual([{ count: 1 }]);
});

fleetTest("stores neither a request nor a run for an unanswered form", async ({ env }) => {
  await openForm(env.url);
  const counts = await databaseFor(env)
    .execute(sql`select (select count(*)::int from fleet_service_requests) as requests,
    (select count(*)::int from process_runs) as runs`);
  expect(counts.rows).toEqual([{ requests: 0, runs: 0 }]);
});

fleetTest(
  "lists Dispatch and hides the public service request in an employee's menu",
  async ({ env }) => {
    await env.seed.owner();
    const employee = await signInEmployee(env, "Jo");
    const response = await employee.browser.graphql("{ manualProcesses { id } }");
    const body = (await response.json()) as { data: { manualProcesses: { id: string }[] } };
    const ids = body.data.manualProcesses.map((process) => process.id);
    expect(ids).toContain("acme.fleet/dispatch");
    expect(ids).not.toContain("acme.fleet/service-request");
  },
);

test("returns not found when Fleet is absent", async ({ env }) => {
  const response = await post(env.url + startPath, {});
  expect(response.status).toBe(404);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(await response.json()).toMatchObject({
    error: { code: "NOT_FOUND", message: "There is no such process." },
  });
});

fleetTest("serves the public form with Fleet's allowed framing origin", async ({ env }) => {
  await env.restart({ webDir });
  const response = await fetch(env.url + "/f/acme.fleet/service-request");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-security-policy")).toBe(
    "frame-ancestors https://acme.example",
  );
});

fleetTest("leaves the Dispatch page free of the public framing policy", async ({ env }) => {
  await env.restart({ webDir });
  const response = await fetch(env.url + "/apps/acme.fleet/dispatch");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-security-policy")).toBeNull();
});

const startPath = "/api/public-processes/acme.fleet/service-request/screen-runs";
const webDir = fileURLToPath(new URL("../../../web/", import.meta.url));
const request = { name: "Jo", email: "jo@example.com", details: "Oil change" };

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
    screenRun: { id: expect.any(String) as unknown, page: { stepKey: "request", visit: 1 } },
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
