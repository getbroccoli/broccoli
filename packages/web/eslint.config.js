import {
  apolloHooksConfig,
  cacheWritesConfig,
  fetchPolicyConfig,
  eslintConfig,
  maxLinesPerFunctionConfig,
  optionalModuleConfig,
  restrictedSyntax,
  webDocumentsConfig,
} from "@getbroccoli/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";

// The core schema: the app's documents never select what a module adds.
const CORE_SCHEMA = "../api/src/**/*.graphql";

// importRules.json allows module packages by name, so the registry names the browser entry here.
const MODULE_SERVER_ENTRY = {
  selector:
    ":matches(ImportDeclaration, ImportExpression) > Literal.source[value=/^@getbroccoli\\x2Fmodule-[^\\x2F]+(?!\\x2Fweb$)(\\x2F|$)/]",
  message: 'Import a module\'s screens from its "/web" entry, never its server code.',
};

export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["src/__generated__/"]),
  // A component's markup is one level of abstraction, so it may run longer (RULE73).
  maxLinesPerFunctionConfig(50, 170),
  // A build may leave time off, expenses or inventory out: only the module list names them.
  optionalModuleConfig({
    ids: ["timeOff", "expenses", "inventory"],
    schema: "../{api,module-*}/src/**/*.graphql",
    moduleSdl: "../module-{time-off,expenses}/**",
    entryPoints: ["src/modules.ts"],
  }),
  {
    files: ["**/*.{js,ts,tsx}"],
    extends: [
      reactHooks.configs.flat.recommended,
      // Route files export `Route` next to their components, as TanStack Router expects.
      reactRefresh.configs.vite({ allowExportNames: ["Route"] }),
    ],
  },
  {
    // Route guards throw TanStack Router's redirect, which narrows the route context.
    files: ["src/routes/**", "src/features/setup/SetupLayout/setupSteps.ts"],
    rules: {
      "@typescript-eslint/only-throw-error": [
        "error",
        { allow: [{ from: "package", package: "@tanstack/router-core", name: "Redirect" }] },
      ],
    },
  },
  {
    // Named by their tool: route file names are URLs.
    files: ["src/routes/**"],
    rules: {
      "check-file/filename-naming-convention": "off",
      "check-file/folder-naming-convention": "off",
    },
  },
  {
    files: ["src/modules.ts"],
    rules: { "no-restricted-syntax": restrictedSyntax(MODULE_SERVER_ENTRY) },
  },
  apolloHooksConfig({ folder: "src" }),
  cacheWritesConfig({ folder: "src", ignores: ["src/apollo/**"] }),
  fetchPolicyConfig({ folder: "src" }),
  webDocumentsConfig({ folder: "src", schema: CORE_SCHEMA }),
);
