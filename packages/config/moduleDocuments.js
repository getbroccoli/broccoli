import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildASTSchema,
  concatAST,
  FieldsOnCorrectTypeRule,
  Kind,
  KnownArgumentNamesRule,
  KnownTypeNamesRule,
  parse,
  validate,
  ValuesOfCorrectTypeRule,
  visit,
} from "graphql";

/**
 * ESLint config for an app that may run without its optional modules (docs/architecture.md):
 * every GraphQL document validates against the schema without the modules' SDL, with the
 * fragments it spreads, so none selects their fields, types or enum values; and no code names a
 * module's id, so the app's features take their parts through their extension points.
 * @param {{ ids: string[]; schema: string; moduleSdl: string; entryPoints: string[] }} options
 *   The modules' ids; globs: the API's SDL and the modules' SDL among it, and the files that may
 *   still name them, such as the module list.
 */
export function optionalModuleConfig({ ids, schema, moduleSdl, entryPoints }) {
  return [
    {
      files: ["src/**/*.graphql"],
      plugins: PLUGINS,
      rules: { "broccoli-modules/module-documents": ["error", { schema, moduleSdl }] },
    },
    moduleIdConfig({ ids, ignores: entryPoints }),
  ];
}

/**
 * ESLint config that reports optional modules' ids in source code outside tests and `ignores`, such as the
 * API's core, which takes every optional module's parts through extension points.
 * @param {{ ids: string[]; ignores?: string[] }} options
 */
export function moduleIdConfig({ ids, ignores = [] }) {
  return {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", ...ignores],
    plugins: PLUGINS,
    rules: { "broccoli-modules/module-id": ["error", { ids }] },
  };
}

/**
 * Where a document breaks the schema without a module: fields, types, arguments and enum values
 * it does not have, in the document or the fragments it spreads from `fragments`.
 * @param {import("graphql").GraphQLSchema} schema The schema without the module.
 * @param {import("graphql").DocumentNode} document
 * @param {Map<string, import("graphql").FragmentDefinitionNode>} fragments Every document's fragments, by name.
 * @returns {{ message: string; line: number; column: number }[]}
 */
export function moduleDocumentProblems(schema, document, fragments) {
  const definitions = withSpreadFragments(document.definitions, fragments);
  return validate(schema, { ...document, definitions }, RULES).map(({ message, locations }) => ({
    message,
    line: locations?.[0]?.line ?? 1,
    column: locations?.[0]?.column ?? 1,
  }));
}

/**
 * Builds the schema from SDL the way the API composes it: each module declares its own
 * `type Query`, `enum RecordType` and others, so a repeated definition extends the first.
 * @param {string[]} sdl
 */
export function mergedSchema(sdl) {
  const seen = new Set();
  const document = concatAST(sdl.map((text) => parse(text)));
  const definitions = document.definitions.map((definition) => {
    const extension = EXTENSIONS[definition.kind];
    if (!extension) return definition;
    const repeated = seen.has(definition.name.value);
    seen.add(definition.name.value);
    return repeated ? { ...definition, kind: extension } : definition;
  });
  return buildASTSchema({ ...document, definitions }, { assumeValidSDL: true });
}

const RULES = [
  FieldsOnCorrectTypeRule,
  KnownTypeNamesRule,
  KnownArgumentNamesRule,
  ValuesOfCorrectTypeRule,
];

const EXTENSIONS = {
  [Kind.OBJECT_TYPE_DEFINITION]: Kind.OBJECT_TYPE_EXTENSION,
  [Kind.INPUT_OBJECT_TYPE_DEFINITION]: Kind.INPUT_OBJECT_TYPE_EXTENSION,
  [Kind.ENUM_TYPE_DEFINITION]: Kind.ENUM_TYPE_EXTENSION,
  [Kind.INTERFACE_TYPE_DEFINITION]: Kind.INTERFACE_TYPE_EXTENSION,
  [Kind.UNION_TYPE_DEFINITION]: Kind.UNION_TYPE_EXTENSION,
};

/** Reports each problem where the document breaks the schema without the module. */
const moduleDocumentsRule = {
  meta: {
    type: "problem",
    docs: { description: "No document outside a module selects what only the module adds." },
    schema: [
      {
        type: "object",
        properties: { schema: { type: "string" }, moduleSdl: { type: "string" } },
        required: ["schema", "moduleSdl"],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const [{ schema, moduleSdl }] = context.options;
    const { cwd } = context;
    return {
      Document() {
        const problems = moduleDocumentProblems(
          schemaWithout(cwd, schema, moduleSdl),
          parse(context.sourceCode.text),
          fragmentsOf(cwd),
        );
        for (const { message, line, column } of problems) {
          context.report({ loc: { line, column: column - 1 }, message });
        }
      },
    };
  },
};

/** Read once per lint run: the schema without the module, and every document's fragments. */
const cache = new Map();

function schemaWithout(cwd, schema, moduleSdl) {
  const key = `schema:${cwd}:${schema}:${moduleSdl}`;
  if (!cache.has(key)) {
    const paths = globSync(schema, { cwd, exclude: [moduleSdl] });
    cache.set(key, mergedSchema(paths.map((path) => readFileSync(join(cwd, path), "utf8"))));
  }
  return cache.get(key);
}

function fragmentsOf(cwd) {
  const key = `fragments:${cwd}`;
  if (!cache.has(key)) {
    const fragments = globSync("src/**/*.graphql", { cwd })
      .flatMap((path) => parse(readFileSync(join(cwd, path), "utf8")).definitions)
      .filter(({ kind }) => kind === Kind.FRAGMENT_DEFINITION);
    cache.set(key, new Map(fragments.map((fragment) => [fragment.name.value, fragment])));
  }
  return cache.get(key);
}

/** The definitions with every fragment they spread, transitively, from `fragments`. */
function withSpreadFragments(definitions, fragments) {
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

/** Reports an optional module's id as a literal: a feature it extends declares an extension point instead. */
export const moduleIdRule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { ids: { type: "array", items: { type: "string" } } },
        required: ["ids"],
      },
    ],
  },
  create(context) {
    const ids = new Set(context.options[0].ids);
    return {
      Literal(node) {
        if (ids.has(node.value)) {
          context.report({
            node,
            message: `Only the ${node.value} module and its entry points name it; take its parts through an extension point.`,
          });
        }
      },
    };
  },
};

/** One plugin object for both configs: ESLint refuses a plugin name defined twice differently. */
const PLUGINS = {
  "broccoli-modules": {
    rules: { "module-documents": moduleDocumentsRule, "module-id": moduleIdRule },
  },
};
