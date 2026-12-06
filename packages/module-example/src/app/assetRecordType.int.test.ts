import { ApplicationError } from "@broccoli/sdk";

import { assetRecordType, expect, seedAsset, signedIn, test } from "#test/support";

test("refuses to list assets for a caller without an asset read grant", async ({ orm }) => {
  await seedAsset(orm, { name: "Asset 1" });
  const caller = signedIn(orm, { employeeId: null, grants: [] });

  const page = assetRecordType(orm).port!.list(caller, {});

  await expect(page).rejects.toBeInstanceOf(ApplicationError);
  await expect(page).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("filters assets by a substring of the name", async ({ orm }) => {
  const match = await seedAsset(orm, { name: "Asset 1" });
  await seedAsset(orm, { name: "Equipment 2" });
  const caller = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "acme.example.asset.read.all",
        object: "acme.example.asset",
        actions: ["read"],
        scope: "all",
      },
    ],
  });

  const page = await assetRecordType(orm).port!.list(caller, {
    filter: [{ field: "name", contains: "sse" }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});
