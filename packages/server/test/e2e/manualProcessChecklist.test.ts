import type { Browser, TestEnv } from "@getbroccoli/api/testing";
import { seedAsset, seedItem } from "@getbroccoli/module-example/testing";

import {
  databaseFor,
  expect,
  exampleTest,
  notFound,
  signInEmployee,
  startScreenRun,
} from "#test/support";

exampleTest(
  "Ben's checklist shows 2 of 30 points, open items, done ones folded and the newest first",
  async ({ env }) => {
    const { ben, asset } = await checklistAsset(env);

    const { screenRun, error } = await startScreenRun(ben.browser, {
      processKey: "checklist",
      recordId: asset,
    });

    expect(error).toBeNull();
    expect(screenRun?.page).toMatchObject({
      stepKey: "checklist",
      stateJson: { run: { subject: asset } },
      specJson: {
        elements: {
          progress: { type: "Progress", props: { done: "pointsDone", total: "pointsTotal" } },
          openList: { type: "RecordList", props: { checkField: "done" } },
          done: { type: "RecordList", props: { checkField: "done", fold: { title: "Done" } } },
          latestList: {
            type: "RecordList",
            props: { order: { field: "date", direction: "DESC" } },
          },
        },
      },
    });
    expect(await assetValues(ben.browser, asset)).toEqual([
      { valuesJson: { name: "Asset 2", pointsDone: 2, pointsTotal: 30 } },
    ]);
    expect(await itemTitles(ben.browser, [ofAsset(asset), openStatus])).toEqual([
      "C-4",
      "C-5",
      "C-6",
      "C-7",
      "C-8",
    ]);
    expect(await itemTitles(ben.browser, [ofAsset(asset), doneStatus])).toEqual([
      "C-1",
      "C-2",
      "C-3",
    ]);
    expect(await itemTitles(ben.browser, [ofAsset(asset)], newestFirst)).toEqual([
      "C-7",
      "C-6",
      "C-5",
      "C-4",
      "C-3",
      "C-2",
      "C-1",
      "C-8",
    ]);
  },
);

exampleTest("an open item reads its points, assignee and done for its row", async ({ env }) => {
  const { ben, samuel, asset } = await checklistAsset(env);

  const rows = await items(ben.browser, [
    ofAsset(asset),
    { field: "reference", equalsJson: "C-4" },
  ]);

  expect(rows).toEqual([
    { title: "C-4", valuesJson: { reference: "C-4", points: 8, assignee: samuel.id, done: false } },
  ]);
});

exampleTest(
  "Samuel without an asset grant opens no checklist and lists only his own items",
  async ({ env }) => {
    const { samuel, asset } = await checklistAsset(env);

    const { screenRun, error } = await startScreenRun(samuel.browser, {
      processKey: "checklist",
      recordId: asset,
    });

    expect(screenRun).toBeNull();
    expect(error).toEqual(notFound());
    expect(await itemTitles(samuel.browser, [ofAsset(asset)])).toEqual([
      "C-2",
      "C-4",
      "C-6",
      "C-8",
    ]);
  },
);

const openStatus = { field: "status", inJson: ["planned", "active"] };
const doneStatus = { field: "status", equalsJson: "done" };
const newestFirst = { field: "date", direction: "DESC" };

function ofAsset(asset: string) {
  return { field: "asset", equalsJson: asset };
}

/** Asset 2 with eight items, assignees alternating Ben and Samuel: 2 of 30 points done, C-8 undated. */
async function checklistAsset(env: TestEnv) {
  await env.seed.owner();
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const samuel = await signInEmployee(env, "Samuel");
  const orm = databaseFor(env);
  const asset = await seedAsset(orm, { name: "Asset 2" });
  const seeds = [
    { status: "done", points: 1 },
    { status: "done", points: 1 },
    { status: "done", points: null },
    { status: "planned", points: 8 },
    { status: "planned", points: 8 },
    { status: "active", points: 5 },
    { status: "planned", points: 5 },
    { status: "active", points: 2 },
  ] as const;
  for (const [index, { status, points }] of seeds.entries()) {
    await seedItem(orm, {
      reference: `C-${index + 1}`,
      assetId: asset,
      assigneeId: index % 2 === 0 ? ben.id : samuel.id,
      date: index < 7 ? `2026-11-0${index + 1}` : null,
      status,
      points,
    });
  }
  return { ben, samuel, asset };
}

async function assetValues(browser: Browser, asset: string) {
  const response = await browser.graphql(
    `query($ids: [ID!]!) {
      recordsByIds(recordType: "acme.example.Asset", ids: $ids, fields: ["name", "pointsDone", "pointsTotal"]) { valuesJson }
    }`,
    { ids: [asset] },
  );
  const body = (await response.json()) as { data: { recordsByIds: unknown[] } };
  expect(body).not.toHaveProperty("errors");
  return body.data.recordsByIds;
}

async function itemTitles(browser: Browser, filter: unknown[], order?: unknown) {
  return (await items(browser, filter, order)).map(({ title }) => title);
}

async function items(browser: Browser, filter: unknown[], order?: unknown) {
  const response = await browser.graphql(
    `query($filter: [RecordFieldFilter!], $order: RecordOrder) {
      records(recordType: "acme.example.Item", filter: $filter, order: $order, fields: ["reference", "points", "assignee", "done"]) {
        edges { node { title valuesJson } }
      }
    }`,
    { filter, order },
  );
  const body = (await response.json()) as {
    data: { records: { edges: { node: { title: string; valuesJson: unknown } }[] } };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.records.edges.map(({ node }) => node);
}
