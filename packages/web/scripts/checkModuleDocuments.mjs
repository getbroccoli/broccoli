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
  ValuesOfCorrectTypeRule,
  visit,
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
/** Repeated type definitions become extensions of the first. */
const EXTENSIONS = {
  [Kind.OBJECT_TYPE_DEFINITION]: Kind.OBJECT_TYPE_EXTENSION,
  [Kind.INPUT_OBJECT_TYPE_DEFINITION]: Kind.INPUT_OBJECT_TYPE_EXTENSION,
  [Kind.ENUM_TYPE_DEFINITION]: Kind.ENUM_TYPE_EXTENSION,
  [Kind.INTERFACE_TYPE_DEFINITION]: Kind.INTERFACE_TYPE_EXTENSION,
  [Kind.UNION_TYPE_DEFINITION]: Kind.UNION_TYPE_EXTENSION,
};
const RULES = [
  FieldsOnCorrectTypeRule,
  KnownTypeNamesRule,
  KnownArgumentNamesRule,
  ValuesOfCorrectTypeRule,
];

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
const parsed = new Map(
  globSync("src/**/*.graphql").map((path) => [path, parse(readFileSync(path, "utf8"))]),
);
const fragments = new Map(
  [...parsed.values()]
    .flatMap(({ definitions }) => definitions)
    .filter(({ kind }) => kind === Kind.FRAGMENT_DEFINITION)
    .map((fragment) => [fragment.name.value, fragment]),
);
let failures = 0;
for (const [path, document] of parsed) {
  if (path.startsWith("src/features/timeOff/") || MIXED_TIME_OFF_DOCUMENTS.includes(path)) continue;
  // With the fragments it spreads from other documents, which a build without time off runs too.
  const withFragments = { ...document, definitions: withSpreadFragments(document.definitions) };
  for (const { message, locations } of validate(schema, withFragments, RULES)) {
    console.error(`${path}:${locations?.[0]?.line ?? 0}: ${message}`);
    failures += 1;
  }
}
if (failures > 0) {
  console.error("These documents do not validate against the schema without time off.");
  process.exitCode = 1;
}

/** Modules each declare `type Query`, `enum RecordType` and others: later ones extend the first. */
function mergeTypes(document) {
  const seen = new Set();
  const definitions = document.definitions.map((definition) => {
    const extension = EXTENSIONS[definition.kind];
    if (!extension) return definition;
    const repeated = seen.has(definition.name.value);
    seen.add(definition.name.value);
    return repeated ? { ...definition, kind: extension } : definition;
  });
  return { ...document, definitions };
}

/** The definitions with every fragment they spread, transitively, from any document. */
function withSpreadFragments(definitions) {
  const all = [...definitions];
  const names = new Set(
    definitions
      .filter(({ kind }) => kind === Kind.FRAGMENT_DEFINITION)
      .map(({ name }) => name.value),
  );
  for (let index = 0; index < all.length; index += 1) {
    visit(all[index], {
      FragmentSpread({ name }) {
        if (names.has(name.value) || !fragments.has(name.value)) return;
        names.add(name.value);
        all.push(fragments.get(name.value));
      },
    });
  }
  return all;
}
