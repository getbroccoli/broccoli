import js from "@eslint/js";
import checkFile from "eslint-plugin-check-file";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

import { importRulesConfig } from "./importRules.js";
import { maxLinesPerFunctionConfig } from "./maxLinesPerFunction.js";
import { mutationPayloadsConfig } from "./mutationPayloads.js";
import {
  apolloHooksConfig,
  cacheWritesConfig,
  fetchPolicyConfig,
  webDocumentsConfig,
} from "./webDocuments.js";

export { moduleIdConfig, optionalModuleConfig } from "./moduleDocuments.js";
export { mutationPayloadsConfig } from "./mutationPayloads.js";

const MAX_LINES_PER_FILE = 300;
// Cases that share fixtures stay together, so a test file may run longer.
const MAX_LINES_PER_TEST_FILE = 600;
const MAX_LINES_PER_FUNCTION = 50;
// A component's markup is one level of abstraction, so it may run longer (RULE73).
const MAX_LINES_PER_COMPONENT = 170;

// The API's schema, which a module's own SDL extends.
const CORE_SCHEMA = "node_modules/@getbroccoli/api/schema.gen.graphql";

// Letters and digits only: camelCase, or PascalCase for React components and their folders.
const CAMEL_OR_PASCAL_CASE = "+([a-zA-Z0-9])";

// RULE1 and RULE10 in docs/code-quality.md.
const RESTRICTED_SYNTAX = [
  {
    selector: "ExportAllDeclaration",
    message: "List each export by name, so index.ts states the module's contract.",
  },
  {
    selector:
      "ExportNamedDeclaration > TSTypeAliasDeclaration > TSTypeReference[typeName.name='ReturnType']",
    message: "Declare the contract as an exported interface and have the factory return it.",
  },
];

// RULE69 in docs/code-quality.md.
const EMAIL_TEMPLATE_OUTSIDE_EMAIL_FILE = {
  selector: "VariableDeclarator[id.typeAnnotation.typeAnnotation.typeName.name='EmailTemplate']",
  message: "Put an email template in its own <name>.email.ts file next to the code that sends it.",
};

// RULE65 in docs/code-quality.md.
const REGISTRY_ENTRY_OUTSIDE_REGISTRATIONS = {
  selector: "TSModuleDeclaration[id.value=/^@getbroccoli\\x2Fsdk/]",
  message: "Add entries to core's shared registries in the module's app/registrations.ts.",
};

// RULE36 in docs/code-quality.md.
const HARD_CODED_TEXT = {
  selector:
    ":matches(JSXText[value=/[A-Za-z]{2}/], JSXAttribute[name.name=/^(aria-label|alt|label|placeholder|title)$/] > Literal[value=/[A-Za-z]{2}/])",
  message: "Show text to people through t().",
};

// RULE81 in docs/code-quality.md.
export const IMPORT_FOR_EFFECT = {
  selector: "ImportDeclaration[specifiers.length=0][source.value!=/\\.css$/]",
  message: "Export a named function and call it; importing a web file does nothing by itself.",
};

// RULE78 in docs/code-quality.md.
const TRUSTED_CALL = {
  selector: "CallExpression[callee.property.name='trusted']",
  message: "A person's request arrives here: use the handle's checked methods, never trusted(tx).",
};

/**
 * The shared `no-restricted-syntax` setting with `extra` selectors, for files that refuse more.
 * @param {...{ selector: string; message: string }} extra The added selectors.
 */
export function restrictedSyntax(...extra) {
  return [
    "error",
    ...RESTRICTED_SYNTAX,
    EMAIL_TEMPLATE_OUTSIDE_EMAIL_FILE,
    REGISTRY_ENTRY_OUTSIDE_REGISTRATIONS,
    ...extra,
  ];
}

/**
 * Builds the shared ESLint flat config for one package.
 * @param {string} packageDir Absolute path of the package, used to find its tsconfig.json.
 */
export function eslintConfig(packageDir) {
  return defineConfig(
    globalIgnores(["dist/", "coverage/", "**/*.gen.ts"]),
    {
      // Scoped to code, so GraphQL documents can use their own parser and rules.
      files: ["**/*.{js,ts,tsx}"],
      extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir: packageDir },
      },
      rules: {
        "max-lines": maxLines(MAX_LINES_PER_FILE),
        // Modules fill interfaces such as Jobs by declaration merging (RULE65).
        "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "always" }],
        // Vitest reads a fixture's dependencies from its first parameter, `{}` for none.
        "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
        // TanStack Router's redirect and not-found signals are thrown, but are no errors.
        "@typescript-eslint/only-throw-error": [
          "error",
          {
            allow: [
              {
                from: "package",
                package: "@tanstack/router-core",
                name: ["Redirect", "NotFoundError"],
              },
            ],
          },
        ],
        "no-restricted-syntax": restrictedSyntax(),
      },
    },
    {
      files: ["**/*.test.{ts,tsx}"],
      rules: { "max-lines": maxLines(MAX_LINES_PER_TEST_FILE) },
    },
    {
      files: ["**/*.email.ts"],
      rules: { "no-restricted-syntax": ["error", ...RESTRICTED_SYNTAX] },
    },
    {
      // Tests register entries of their own.
      files: ["**/registrations.ts", "**/*.test.ts", "test/**/*.ts"],
      rules: {
        "no-restricted-syntax": ["error", ...RESTRICTED_SYNTAX, EMAIL_TEMPLATE_OUTSIDE_EMAIL_FILE],
      },
    },
    {
      // GraphQL resolvers and MCP tools, where a person's or their agent's request arrives.
      files: ["src/**/graphql/**/*.ts", "src/**/mcp/**/*.ts", "src/**/agent/**/*.ts"],
      rules: {
        "no-restricted-syntax": restrictedSyntax(TRUSTED_CALL),
      },
    },
    {
      files: ["**/*.js"],
      extends: [tseslint.configs.disableTypeChecked],
    },
    {
      // File and folder names: see RULE4 in docs/code-quality.md.
      files: ["{src,web}/**/*.{ts,tsx}", "test/**/*.ts"],
      plugins: { "check-file": checkFile },
      rules: {
        "check-file/filename-naming-convention": [
          "error",
          { "**/*.ts": "CAMEL_CASE", "**/*.tsx": CAMEL_OR_PASCAL_CASE },
          // `getCompany.int.test.ts` is checked as `getCompany`.
          { ignoreMiddleExtensions: true },
        ],
        "check-file/folder-naming-convention": [
          "error",
          {
            "src/**/": CAMEL_OR_PASCAL_CASE,
            "test/**/": CAMEL_OR_PASCAL_CASE,
            "web/**/": CAMEL_OR_PASCAL_CASE,
          },
        ],
      },
    },
    maxLinesPerFunctionConfig(MAX_LINES_PER_FUNCTION, MAX_LINES_PER_COMPONENT),
    // What each folder may import: see the package's importRules.json.
    importRulesConfig(packageDir),
  );
}

/**
 * Builds the ESLint flat config of a module package, with server code in `src/` and screens in `web/`.
 * One with GraphQL files needs `@getbroccoli/api` as a dev dependency, for the schema.
 * @param {string} packageDir Absolute path of the package.
 */
export function moduleConfig(packageDir) {
  const documents = "web/**/*.graphql";
  return defineConfig(
    eslintConfig(packageDir),
    globalIgnores(["web/__generated__/"]),
    mutationPayloadsConfig([CORE_SCHEMA], documents),
    webCodeConfig({ folder: "web", schema: [CORE_SCHEMA, "src/**/*.graphql"] }),
  );
}

/**
 * ESLint config for a package's React code and GraphQL documents in `folder`.
 * @param {{ folder: string; schema: string | string[]; apolloHooks?: string[]; cacheWriters?: string[] }} options
 *   The source folder, the schema's SDL globs, and the files that implement the shared Apollo
 *   hooks and cache helpers.
 */
export function webCodeConfig({ folder, schema, apolloHooks = [], cacheWriters = [] }) {
  return defineConfig(
    { files: [`${folder}/**/*.{ts,tsx}`], extends: [reactHooks.configs.flat.recommended] },
    {
      files: [`${folder}/**/*.ts`],
      rules: { "no-restricted-syntax": restrictedSyntax(IMPORT_FOR_EFFECT) },
    },
    {
      files: [`${folder}/**/*.tsx`],
      rules: { "no-restricted-syntax": restrictedSyntax(IMPORT_FOR_EFFECT, HARD_CODED_TEXT) },
    },
    apolloHooksConfig({ folder, ignores: apolloHooks }),
    cacheWritesConfig({ folder, ignores: cacheWriters }),
    fetchPolicyConfig({ folder }),
    webDocumentsConfig({ folder, schema }),
  );
}

function maxLines(max) {
  return ["error", { max, skipBlankLines: true, skipComments: true }];
}
