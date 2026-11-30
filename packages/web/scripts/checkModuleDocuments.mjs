// A build may leave time off out (docs/architecture.md), so no other feature's GraphQL document
// may select its fields or types: each validates against the schema without time off's SDL.
import { globSync, readFileSync } from "node:fs";

import {
  buildASTSchema,
  concatAST,
  FieldsOnCorrectTypeRule,
  KnownArgumentNamesRule,
  Kind,
  KnownTypeNamesRule,
  parse,
  validate,
} from "graphql";

/** Documents of other features that still select time off fields, until time off's slots take them. */
const MIXED_TIME_OFF_DOCUMENTS = [
  "src/features/employees/ChangeTermsDialog/changeTermsDialog.graphql",
  "src/features/employees/EmployeePanel/EmploymentTermsTab/employmentTermsTab.graphql",
  "src/features/employees/EmployeePanel/allowanceHistory.graphql",
  "src/features/employees/EmployeePanel/employeePanel.graphql",
  "src/features/imports/SetUpTimeOff/timeOffStep.graphql",
  "src/features/settings/TermsSettings/termsSettings.graphql",
  "src/features/today/today.graphql",
];
const RULES = [FieldsOnCorrectTypeRule, KnownTypeNamesRule, KnownArgumentNamesRule];

const schema = buildASTSchema(
  mergeTypes(
    concatAST(
      globSync("../api/src/**/*.graphql", { exclude: ["../api/src/modules/timeOff/**"] }).map(
        (path) => parse(readFileSync(path, "utf8")),
      ),
    ),
  ),
  { assumeValidSDL: true },
);
const documents = globSync("src/**/*.graphql", {
  exclude: ["src/features/timeOff/**", ...MIXED_TIME_OFF_DOCUMENTS],
});
let failures = 0;
for (const path of documents) {
  for (const { message, locations } of validate(schema, parse(readFileSync(path, "utf8")), RULES)) {
    console.error(`${path}:${locations?.[0]?.line ?? 0}: ${message}`);
    failures += 1;
  }
}
if (failures > 0) {
  console.error("Move time off's fields into a document under src/features/timeOff.");
  process.exitCode = 1;
}

/** Each module declares its own `type Query` and `type Mutation`: later ones extend the first. */
function mergeTypes(document) {
  const seen = new Set();
  const definitions = document.definitions.map((definition) => {
    if (definition.kind !== Kind.OBJECT_TYPE_DEFINITION) return definition;
    const repeated = seen.has(definition.name.value);
    seen.add(definition.name.value);
    return repeated ? { ...definition, kind: Kind.OBJECT_TYPE_EXTENSION } : definition;
  });
  return { ...document, definitions };
}
