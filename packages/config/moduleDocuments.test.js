import { RuleTester } from "eslint";
import { parse } from "graphql";
import { expect, it } from "vitest";

import { mergedSchema, moduleDocumentProblems, moduleIdRule } from "./moduleDocuments.js";

const WITHOUT_TIME_OFF = mergedSchema([
  `type Query { me: Employee }
   type Employee { id: ID!, firstName: String!, canCreate(recordType: RecordType!): Boolean! }
   enum RecordType { EMPLOYEE }`,
  // Another module's own `type Query` and `enum RecordType`, as the API composes them.
  `type Query { tasks: [Task!]! }
   type Task { id: ID! }
   enum RecordType { TASK }`,
]);

const problemsOf = (document, fragments = new Map()) =>
  moduleDocumentProblems(WITHOUT_TIME_OFF, parse(document), fragments).map(
    ({ message }) => message,
  );

it("accepts a document that selects only what the build has without the module", () => {
  expect(problemsOf("{ me { id firstName canCreate(recordType: TASK) } tasks { id } }")).toEqual(
    [],
  );
});

it("rejects a field only the module adds", () => {
  expect(problemsOf("{ me { id timeOffTypes { id } } }")).toEqual([
    'Cannot query field "timeOffTypes" on type "Employee".',
  ]);
});

it("rejects an enum value only the module adds", () => {
  expect(problemsOf("{ me { id canCreate(recordType: TIME_OFF) } }")).toEqual([
    'Value "TIME_OFF" does not exist in "RecordType" enum.',
  ]);
});

it("rejects a module field in a fragment spread from another document", () => {
  const fragments = new Map(
    parse("fragment Out_employee on Employee { id whosOut { id } }").definitions.map((fragment) => [
      fragment.name.value,
      fragment,
    ]),
  );

  expect(problemsOf("{ me { id ...Out_employee } }", fragments)).toEqual([
    'Cannot query field "whosOut" on type "Employee".',
  ]);
});

it("reports each optional module's id outside its own code, and nothing else", () => {
  const options = [{ ids: ["timeOff", "expenses"] }];
  new RuleTester().run("module-id", moduleIdRule, {
    valid: [{ code: 'const key = "timeOff.title";', options }],
    invalid: [
      {
        code: 'enabledModules.has("timeOff");',
        options,
        errors: [
          {
            message:
              "Only the timeOff module and its entry points name it; take its parts through an extension point.",
          },
        ],
      },
      {
        code: 'enabledModules.has("expenses");',
        options,
        errors: [
          {
            message:
              "Only the expenses module and its entry points name it; take its parts through an extension point.",
          },
        ],
      },
    ],
  });
});
