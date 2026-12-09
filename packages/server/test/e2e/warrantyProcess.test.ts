import type { Browser, TestEnv } from "@getbroccoli/api/testing";
import { seedAsset } from "@getbroccoli/module-example/testing";

import {
  counts,
  databaseFor,
  expect,
  exampleTest as test,
  signInEmployee,
  startScreenRun,
  submitScreenRunResult,
} from "#test/support";

test("the owner sets an asset's Warranty end on the warranty page, with a history line", async ({
  env,
}) => {
  const { owner, asset } = await warrantyEndOnAssets(env);
  const id = await openWarranty(owner, asset);

  expect(
    await submitScreenRunResult(owner, {
      screenRunId: id,
      visit: 1,
      result: "save",
      stateJson: { warranty: { warrantyEnd: "2027-03-01" } },
    }),
  ).toMatchObject({ endedScreenRunId: id, error: null });

  expect(await readAsset(owner, asset)).toEqual({
    data: {
      recordsByIds: [{ valuesJson: { "custom.warrantyEnd": "2027-03-01" } }],
      recordHistory: {
        edges: [
          {
            node: {
              operation: "UPDATED",
              author: { kind: "SIGNED_IN_USER", email: "owner@example.com" },
              cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/2` },
              changes: [
                { field: "fields.custom.warrantyEnd", oldValue: null, newValue: "2027-03-01" },
              ],
            },
          },
        ],
      },
    },
  });
});

test("Ben, who reads assets but cannot update them, is refused and nothing is stored", async ({
  env,
}) => {
  const { owner, asset } = await warrantyEndOnAssets(env);
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const orm = databaseFor(env);
  const before = await counts(orm);
  const id = await openWarranty(ben.browser, asset);

  const response = await ben.browser.graphql(
    `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) { screenRun { id } error { __typename } } }
    }`,
    {
      input: {
        screenRunId: id,
        visit: 1,
        result: "save",
        stateJson: { warranty: { warrantyEnd: "2027-03-01" } },
      },
    },
  );

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
  expect(await counts(orm)).toEqual(before);
  expect(await readAsset(owner, asset)).toEqual({
    data: {
      recordsByIds: [{ valuesJson: { "custom.warrantyEnd": null } }],
      recordHistory: { edges: [] },
    },
  });
});

/** The owner signed in, with Settings field "Warranty end" on assets, and Asset 1. */
async function warrantyEndOnAssets(env: TestEnv) {
  const { browser } = await env.signInAsOwner();
  const created = await browser.graphql(
    `mutation($input: CustomFieldCreateInput!) {
      customFields { create(input: $input) { field { id } error { __typename } } }
    }`,
    { input: { recordType: "acme.example.Asset", type: "DATE", label: "Warranty end" } },
  );
  expect(await created.json()).toMatchObject({
    data: { customFields: { create: { field: { id: "custom.warrantyEnd" }, error: null } } },
  });
  const asset = await seedAsset(databaseFor(env), { name: "Asset 1" });
  return { owner: browser, asset };
}

async function openWarranty(browser: Browser, asset: string) {
  const { screenRun, error } = await startScreenRun(browser, {
    processKey: "warranty",
    recordId: asset,
  });
  expect(error).toBeNull();
  expect(screenRun).toMatchObject({ page: { visit: 1, stepKey: "warranty" } });
  return screenRun!.id;
}

async function readAsset(browser: Browser, asset: string): Promise<unknown> {
  const response = await browser.graphql(
    `query($asset: ID!) {
      recordsByIds(recordType: "acme.example.Asset", ids: [$asset], fields: ["custom.warrantyEnd"]) { valuesJson }
      recordHistory(recordType: "acme.example.Asset", recordId: $asset, first: 1) {
        edges { node { operation author { kind email } cause { kind ref } changes { field oldValue newValue } } }
      }
    }`,
    { asset },
  );
  return response.json();
}
