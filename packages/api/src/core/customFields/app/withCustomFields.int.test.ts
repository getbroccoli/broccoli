import {
  EXAMPLE_RECORD,
  EXAMPLE_REGISTRATION,
  employeeRecordType,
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

test("a decorated read drops a row returned under the wrong key", async ({ orm }) => {
  const employee = employeeRecordType(orm);
  if (!("permissions" in employee)) throw new Error("Expected a scoped employee type");
  const readable = { id: "readable", title: "Readable", values: {} };
  const other = { id: "other", title: "Private", values: {} };
  const wrapped = withCustomFields(
    {
      ...employee,
      port: {
        label: "Person",
        labelPlural: "People",
        title: "name",
        fields: [],
        list: () => {
          throw new Error("Expected a read by id");
        },
        read: () =>
          Promise.resolve(
            new Map([
              ["wrong", other],
              [readable.id, readable],
            ]),
          ),
      },
    },
    orm,
    { known: () => [], active: () => [] },
    employeesHandle(orm),
  );

  expect(await wrapped.port!.read(EMPLOYEE, ["wrong", other.id, readable.id])).toEqual(
    new Map([[readable.id, readable]]),
  );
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
