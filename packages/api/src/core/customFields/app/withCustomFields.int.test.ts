import { EXAMPLE_REGISTRATION, employeesHandle, expect, OWNER, test } from "#test/support";

import { withCustomFields } from "./withCustomFields";

test("keeps the record type's hidden fields alongside the custom fields", async ({ orm }) => {
  const hiddenByType = new Set(["workingWeek"]);
  const registration = {
    ...EXAMPLE_REGISTRATION,
    hiddenFields: () => Promise.resolve(new Map([["example-1", hiddenByType]])),
  };
  const wrapped = withCustomFields(
    registration,
    orm,
    { known: () => [], active: () => [] },
    employeesHandle(orm),
  );

  const hidden = await wrapped.hiddenFields!(OWNER, ["example-1"]);

  expect(hidden.get("example-1")).toEqual(hiddenByType);
});
