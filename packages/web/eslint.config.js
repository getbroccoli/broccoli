import {
  eslintConfig,
  IMPORT_FOR_EFFECT,
  optionalModuleConfig,
  restrictedSyntax,
  webCodeConfig,
} from "@getbroccoli/config/eslint";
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
  // A build may leave time off, expenses or inventory out: only the module list names them.
  optionalModuleConfig({
    ids: ["timeOff", "expenses", "inventory"],
    schema: "../{api,module-*}/src/**/*.graphql",
    moduleSdl: "../module-{time-off,expenses}/**",
    entryPoints: ["src/modules.ts"],
  }),
  {
    files: ["**/*.{js,ts,tsx}"],
    // Route files export `Route` next to their components, as TanStack Router expects.
    extends: [reactRefresh.configs.vite({ allowExportNames: ["Route"] })],
  },
  {
    // Named by their tool: route file names are URLs.
    files: ["src/routes/**"],
    rules: {
      "check-file/filename-naming-convention": "off",
      "check-file/folder-naming-convention": "off",
    },
  },
  webCodeConfig({
    folder: "src",
    schema: CORE_SCHEMA,
    apolloHooks: ["src/apollo/clientHooks.ts"],
    cacheWriters: ["src/apollo/**"],
  }),
  {
    files: ["src/modules.ts"],
    rules: { "no-restricted-syntax": restrictedSyntax(IMPORT_FOR_EFFECT, MODULE_SERVER_ENTRY) },
  },
);
