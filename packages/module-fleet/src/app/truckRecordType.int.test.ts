import { ApplicationError } from "@broccoli/sdk";

import { truckRecordType, expect, seedTruck, signedIn, test } from "#test/support";

test("refuses to list trucks for a caller without a truck read grant", async ({ orm }) => {
  await seedTruck(orm, { plate: "ACME 1" });
  const caller = signedIn(orm, { employeeId: null, grants: [] });

  const page = truckRecordType(orm).port!.list(caller, {});

  await expect(page).rejects.toBeInstanceOf(ApplicationError);
  await expect(page).rejects.toMatchObject({ code: "FORBIDDEN" });
});
