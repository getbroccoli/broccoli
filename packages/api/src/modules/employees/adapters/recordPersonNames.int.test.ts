import { expect, signedIn, test } from "#test/support";
import { createRecordPersonNames } from "./recordAuthorNames";

test("names only the people the caller may read", async ({ orm, seed }) => {
  const caller = await seed.employee({ firstName: "Anna", lastName: "Hale" });
  const other = await seed.employee({ firstName: "Ben", lastName: "Okafor" });
  const ctx = signedIn(orm, {
    employeeId: caller.id,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });

  const names = await createRecordPersonNames({ orm })(ctx, [caller.id, other.id]);

  expect(names).toEqual(new Map([[caller.id, "Anna Hale"]]));
});
