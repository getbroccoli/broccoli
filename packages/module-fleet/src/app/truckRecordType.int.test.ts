import { ApplicationError } from "@broccoli/sdk";

import { truckRecordType, expect, seedTruck, signedIn, test } from "#test/support";

test("refuses to list trucks for a caller without a truck read grant", async ({ orm }) => {
  await seedTruck(orm, { plate: "ACME 1" });
  const caller = signedIn(orm, { employeeId: null, grants: [] });

  const page = truckRecordType(orm).port!.list(caller, {});

  await expect(page).rejects.toBeInstanceOf(ApplicationError);
  await expect(page).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("filters trucks by a substring of the plate", async ({ orm }) => {
  const match = await seedTruck(orm, { plate: "ACME 1" });
  await seedTruck(orm, { plate: "VAN 2" });
  const caller = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "acme.fleet.truck.read.all",
        object: "acme.fleet.truck",
        actions: ["read"],
        scope: "all",
      },
    ],
  });

  const page = await truckRecordType(orm).port!.list(caller, {
    filter: [{ field: "plate", contains: "cm" }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});
