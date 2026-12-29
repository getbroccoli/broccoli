import type { OptionalModule } from "@getbroccoli/api";
import { parseUuid } from "@getbroccoli/sdk";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import type { PortRecord } from "@getbroccoli/sdk/records";

import {
  type Browser,
  exampleItems,
  exampleTest as test,
  expect,
  ITEM_TYPE,
  TestEnv,
  test as baseTest,
} from "#test/support";

test("returns the full item total with a first page and narrows it by filter and title", async ({
  env,
}) => {
  const { admin } = await exampleItems(env);

  const firstPage = await itemsTotal(admin.browser, { first: 1 });
  const filtered = await itemsTotal(admin.browser, {
    filter: [{ field: "status", equalsJson: "planned" }],
  });
  const searched = await itemsTotal(admin.browser, { titleContains: "i-2" });

  expect(firstPage.edges).toHaveLength(1);
  expect(firstPage.totalCount).toBe(3);
  expect(filtered.totalCount).toBe(2);
  expect(searched.totalCount).toBe(1);
});

test("narrows the item total by a label filter", async ({ env }) => {
  const { admin, own } = await exampleItems(env);
  const label = await createLabel(admin.browser, "Bug");
  const changed = await admin.browser.graphql(
    `mutation($input: SetRecordLabelsInput!) {
      setRecordLabels(input: $input) {
        recordLabels { canChange }
        error { __typename }
      }
    }`,
    { input: { recordType: ITEM_TYPE, recordId: own, labelIds: [label.id] } },
  );
  expect(await changed.json()).toEqual({
    data: { setRecordLabels: { recordLabels: { canChange: true }, error: null } },
  });

  const result = await itemsTotal(admin.browser, {
    filter: [{ field: "labels", inJson: [label.id] }],
  });

  expect(result.totalCount).toBe(1);
});

test("refuses an invalid filter on the total query with the same field error", async ({ env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `{ records(recordType: "acme.example.Item", filter: [{ field: "unknown", isEmpty: true }]) {
      totalCount
    } }`,
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "filter.unknown", code: "not_filterable" }],
        },
      },
    ],
  });
});

test("excludes items an employee may not read from the total", async ({ env }) => {
  const { sam } = await exampleItems(env);

  const result = await itemsTotal(sam.browser, {});

  expect(result.totalCount).toBe(2);
});

test("returns a null total for a record type whose port has no count", async ({ env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `{ records(recordType: "acme.example.Asset") { edges { node { id } } totalCount } }`,
  );
  const body = (await response.json()) as {
    data: { records: { edges: { node: { id: string } }[]; totalCount: number | null } };
  };

  expect(body).not.toHaveProperty("errors");
  expect(body.data.records.edges).toHaveLength(1);
  expect(body.data.records.totalCount).toBeNull();
});

baseTest("loads totalCount only when selected and counts once per list", async () => {
  let countCalls = 0;
  const env = await TestEnv.start({
    modules: [countingModule(() => void countCalls++)],
  });
  try {
    const { browser } = await env.signInAsOwner();

    const unselected = await browser.graphql(
      `{ records(recordType: "acme.counting.Thing") { edges { node { id } } } }`,
    );
    expect(await unselected.json()).toEqual({
      data: { records: { edges: [{ node: { id: countedThingId } }] } },
    });
    expect(countCalls).toBe(0);

    const once = await browser.graphql(
      `{ records(recordType: "acme.counting.Thing") { totalCount } }`,
    );
    expect(await once.json()).toEqual({ data: { records: { totalCount: 5 } } });
    expect(countCalls).toBe(1);

    const aliased = await browser.graphql(
      `{ records(recordType: "acme.counting.Thing") { first: totalCount second: totalCount } }`,
    );
    expect(await aliased.json()).toEqual({
      data: { records: { first: 5, second: 5 } },
    });
    expect(countCalls).toBe(2);
  } finally {
    await env.stop();
  }
});

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.counting.Thing": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    "acme.counting.thing": true;
  }
}

const countedThingId = "00000000-0000-4000-8000-000000000001";

function countingModule(onCount: () => void): OptionalModule {
  const records: PortRecord[] = [{ id: countedThingId, title: "Thing", values: {} }];
  const readable = (ids: readonly string[]) => records.filter(({ id }) => ids.includes(id));
  return {
    definition: {
      id: "acme.counting",
      version: "1.0.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: () => ({
        name: "acme.counting",
        recordTypes: {
          "acme.counting.Thing": {
            graphqlType: "RecordRow",
            canonicalId: parseUuid,
            loadRecords: (ids) =>
              Promise.resolve(new Map(readable(ids).map((record) => [record.id, record]))),
            readableIds: (_ctx, ids) => Promise.resolve(new Set(readable(ids).map(({ id }) => id))),
            port: {
              label: "Thing",
              labelPlural: "Things",
              object: "acme.counting.thing",
              title: "title",
              fields: [{ name: "title", label: "Title", kind: "text" as const }],
              list: () =>
                Promise.resolve({
                  edges: [{ cursor: "cursor-1", node: records[0]! }],
                  pageInfo: { hasNextPage: false, endCursor: "cursor-1" },
                }),
              read: (_ctx, ids) =>
                Promise.resolve(new Map(readable(ids).map((record) => [record.id, record]))),
              count: () => {
                onCount();
                return Promise.resolve(5);
              },
            },
          },
        },
      }),
    },
  };
}

async function itemsTotal(browser: Browser, variables: Record<string, unknown>) {
  const response = await browser.graphql(
    `query ItemsTotal($first: Int, $filter: [RecordFieldFilter!], $titleContains: String) {
      records(recordType: "acme.example.Item", first: $first, filter: $filter, titleContains: $titleContains) {
        edges { node { id } }
        totalCount
      }
    }`,
    variables,
  );
  const body = (await response.json()) as {
    data: { records: { edges: { node: { id: string } }[]; totalCount: number | null } };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.records;
}

async function createLabel(browser: Browser, name: string) {
  const response = await browser.graphql(
    `mutation($input: CreateLabelInput!) {
      createLabel(input: $input) { label { id } error { __typename } }
    }`,
    { input: { name, colour: "RED" } },
  );
  const body = (await response.json()) as {
    data: { createLabel: { label: { id: string } } };
  };
  return body.data.createLabel.label;
}
