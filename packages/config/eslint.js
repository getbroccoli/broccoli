import js from "@eslint/js";
import checkFile from "eslint-plugin-check-file";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

import { importRulesConfig } from "./importRules.js";

export { maxLinesPerFunctionConfig } from "./maxLinesPerFunction.js";
export { moduleIdConfig, optionalModuleConfig } from "./moduleDocuments.js";
export { mutationPayloadsConfig } from "./mutationPayloads.js";
export {
  apolloHooksConfig,
  cacheWritesConfig,
  fetchPolicyConfig,
  webDocumentsConfig,
} from "./webDocuments.js";

const MAX_LINES_PER_FILE = 300;
// Cases that share fixtures stay together, so a test file may run longer.
const MAX_LINES_PER_TEST_FILE = 600;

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
  return ["error", ...RESTRICTED_SYNTAX, EMAIL_TEMPLATE_OUTSIDE_EMAIL_FILE, ...extra];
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
    // What each folder may import: see the package's importRules.json.
    importRulesConfig(packageDir),
  );
}

function maxLines(max) {
  return ["error", { max, skipBlankLines: true, skipComments: true }];
}
