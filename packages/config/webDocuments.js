import graphql from "@graphql-eslint/eslint-plugin";
import checkFile from "eslint-plugin-check-file";

/**
 * ESLint config for a web package's GraphQL documents in `folder`, checked against `schema`.
 * @param {{ folder: string; schema: string | string[] }} options The documents' folder and the schema's SDL globs.
 */
export function webDocumentsConfig({ folder, schema }) {
  return {
    files: [`${folder}/**/*.graphql`],
    languageOptions: {
      parser: graphql.parser,
      parserOptions: { graphQLConfig: { schema, documents: `${folder}/**/*.graphql` } },
    },
    plugins: { "@graphql-eslint": graphql, "check-file": checkFile },
    rules: {
      "check-file/filename-naming-convention": ["error", { "**/*.graphql": "CAMEL_CASE" }],
      // Every query selects `id`, so the normalised cache can identify each object, and every
      // mutation selects its payload's `error` (RULE34 in docs/code-quality.md). No type has both.
      "@graphql-eslint/require-selections": ["error", { fieldName: ["id", "error"] }],
      "@graphql-eslint/executable-definitions": "error",
      "@graphql-eslint/fields-on-correct-type": "error",
      "@graphql-eslint/known-argument-names": "error",
      "@graphql-eslint/known-type-names": "error",
      "@graphql-eslint/no-undefined-variables": "error",
      "@graphql-eslint/no-unused-fragments": "error",
      "@graphql-eslint/no-unused-variables": "error",
      "@graphql-eslint/unique-operation-name": "error",
    },
  };
}

/**
 * RULE51 and RULE63 in docs/code-quality.md: web code runs mutations and reaches the Apollo cache through the web SDK's data helpers.
 * @param {{ folder: string; ignores?: string[] }} options The source folder, and the files that implement those helpers.
 */
export function apolloHooksConfig({ folder, ignores = [] }) {
  return {
    files: [`${folder}/**/*.{ts,tsx}`],
    ignores,
    rules: { "@typescript-eslint/no-restricted-imports": ["error", { paths: APOLLO_HOOKS }] },
  };
}

const APOLLO_HOOKS = [
  {
    name: "@apollo/client/react",
    importNames: ["useMutation"],
    message: 'Run mutations with usePayloadMutation from "@getbroccoli/web-sdk/data".',
  },
  {
    name: "@apollo/client/react",
    importNames: ["useApolloClient"],
    message: 'Access the cache with useCache from "@getbroccoli/web-sdk/data".',
  },
];

/**
 * RULE63 in docs/code-quality.md: a web package's feature writes the Apollo cache only in its `cache.ts`; its tests may stand in for one.
 * @param {{ folder: string; ignores?: string[] }} options The source folder, and other files that may write it.
 */
export function cacheWritesConfig({ folder, ignores = [] }) {
  return {
    files: [`${folder}/**/*.{ts,tsx}`],
    ignores: [`${folder}/**/cache.ts`, `${folder}/**/*.test.{ts,tsx}`, ...ignores],
    rules: {
      "no-restricted-properties": [
        "error",
        ...CACHE_WRITES.map((property) => ({
          property,
          message: "Write the Apollo cache in the feature's cache.ts.",
        })),
      ],
    },
  };
}

const CACHE_WRITES = [
  "evict",
  "gc",
  "modify",
  "updateQuery",
  "updateFragment",
  "writeQuery",
  "writeFragment",
];

/**
 * RULE79 in docs/code-quality.md: a query reads the cache first, as live nudges keep it fresh; a
 * fetch policy other than `cache-first` states its reason in a comment above it or its statement.
 * @param {{ folder: string }} options The source folder.
 */
export function fetchPolicyConfig({ folder }) {
  return {
    files: [`${folder}/**/*.{ts,tsx}`],
    ignores: [`${folder}/**/*.test.{ts,tsx}`],
    plugins: { broccoliFetchPolicy: { rules: { "fetch-policy-reason": fetchPolicyReasonRule } } },
    rules: { "broccoliFetchPolicy/fetch-policy-reason": "error" },
  };
}

const FETCH_POLICY_KEYS = new Set(["fetchPolicy", "nextFetchPolicy"]);

const fetchPolicyReasonRule = {
  meta: {
    type: "suggestion",
    docs: { description: "A fetch policy other than `cache-first` states its reason." },
    schema: [],
  },
  create(context) {
    return {
      Property(node) {
        const name = node.key.type === "Identifier" ? node.key.name : node.key.value;
        if (!FETCH_POLICY_KEYS.has(name)) return;
        if (node.value.type === "Literal" && node.value.value === "cache-first") return;
        if (hasReason(context.sourceCode, node)) return;
        context.report({
          node,
          message:
            "Live nudges keep the cache fresh: drop this fetch policy, or say in a comment above it why the cache cannot serve this query.",
        });
      },
    };
  },
};

/** Whether a comment sits right above the property or above a node holding it, up to its statement. */
function hasReason(sourceCode, property) {
  for (let node = property; node; node = node.parent) {
    if (sourceCode.getCommentsBefore(node).length > 0) return true;
    if (node.type.endsWith("Statement") || node.type.endsWith("Declaration")) return false;
  }
  return false;
}
