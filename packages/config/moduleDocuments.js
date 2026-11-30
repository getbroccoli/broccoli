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
 * ESLint config for a module a build may leave out (docs/architecture.md): every GraphQL document
 * outside its own folder validates against the schema without its SDL, with the fragments it
 * spreads, so none selects the module's fields, types or enum values.
 * @param {{ schema: string; moduleSdl: string; moduleDocuments: string; mixedDocuments?: string[] }} options
 *   Globs: the API's SDL, the module's SDL among it, the module's own documents, and documents of
 *   other features that still mix the module in until they move.
 */
export function moduleDocumentsConfig({ schema, moduleSdl, moduleDocuments, mixedDocuments = [] }) {
  return {
    files: ["src/**/*.graphql"],
    ignores: [moduleDocuments, ...mixedDocuments],
    plugins: { broccoli: { rules: { "module-documents": moduleDocumentsRule } } },
    rules: { "broccoli/module-documents": ["error", { schema, moduleSdl }] },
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
