import {
  EXAMPLE_RECORD,
  EXAMPLE_REGISTRATION,
  employeesHandle,
  EMPLOYEE,
  expect,
  test,
} from "#test/support";

import type { CustomField } from "../domain";
import { withCustomFields } from "./withCustomFields";

test("keeps a record type's hidden fields alongside its hidden sensitive custom fields", async ({
  orm,
}) => {
  const { recordId } = EXAMPLE_RECORD;
  const registration = {
    ...EXAMPLE_REGISTRATION,
    hiddenFields: () => Promise.resolve(new Map([[recordId, new Set(["title"])]])),
  };
  const wrapped = withCustomFields(
    registration,
    orm,
    { known: () => [salary], active: () => [salary] },
    employeesHandle(orm),
  );

  const hidden = await wrapped.hiddenFields!(EMPLOYEE, [recordId]);

  expect(hidden.get(recordId)).toEqual(new Set(["title", "fields.example.salary"]));
});

const salary: CustomField = {
  module: "example",
  recordType: "example",
  on: "Example",
  id: "example.salary",
  label: "Salary",
  type: "number",
  position: 1,
  active: true,
  sensitive: true,
  inList: false,
  options: [],
};
