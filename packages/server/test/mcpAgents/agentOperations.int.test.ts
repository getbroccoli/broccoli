import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isObjectType } from "graphql";

import { defaultOperationDocuments, expect, test } from "#test/support";

const { schema, documents } = defaultOperationDocuments(appTypeDefs());

test("an agent can call every query and mutation of the app by its name", () => {
  const mutations = rootFields("Mutation").flatMap(([name, type]) =>
    isObjectType(type) && !type.name.endsWith("Payload")
      ? Object.keys(type.getFields()).map((field) => `${name}.${field}`)
      : name,
  );
  const queries = rootFields("Query").map(([name]) => name);

  expect(mutations).toEqual(
    expect.arrayContaining(["expenses.update", "tasks.approve", "employees.setBankAccount"]),
  );
  expect([...documents.keys(), "appPages.call"].sort()).toEqual([...queries, ...mutations].sort());
});

test("every operation answers an agent that names no fields", () => {
  const failures = [...documents].flatMap(([name, build]) => {
    try {
      build();
      return [];
    } catch (error) {
      return [`${name}: ${(error as Error).message}`];
    }
  });

  expect(failures).toEqual([]);
});

function rootFields(root: "Query" | "Mutation") {
  const type = schema.getType(root);
  if (!isObjectType(type)) throw new Error(`The schema has no ${root}`);
  return Object.entries(type.getFields()).map(([name, field]) => {
    const named = "ofType" in field.type ? field.type.ofType : field.type;
    return [name, named] as const;
  });
}

/** The SDL of the core, its modules and the built-in optional modules. */
function appTypeDefs() {
  const packages = resolve(import.meta.dirname, "../../..");
  return globSync(
    "{api,module-expenses,module-inventory,module-time-off}/src/**/graphql/schema.graphql",
    {
      cwd: packages,
      // `createSchema` adds the core's own.
      exclude: ["api/src/core/graphql/schema.graphql"],
    },
  ).map((file) => readFileSync(resolve(packages, file), "utf8"));
}
