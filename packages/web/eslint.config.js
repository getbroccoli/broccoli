import {
  cacheWritesConfig,
  eslintConfig,
  maxLinesPerFunctionConfig,
  optionalModuleConfig,
  webDocumentsConfig,
} from "@broccoli/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";

// The core schema: the app's documents never select what a module adds.
const CORE_SCHEMA = "../api/src/**/*.graphql";

const APOLLO_HOOKS = [
  // RULE51 in docs/code-quality.md: a payload error must never pass as success.
  {
    name: "@apollo/client/react",
    importNames: ["useMutation"],
    message: 'Run mutations with usePayloadMutation from "@broccoli/web-sdk/data".',
  },
  {
    name: "@apollo/client/react",
    importNames: ["useApolloClient"],
    message: 'Access the cache with useCache from "@broccoli/web-sdk/data".',
  },
];

export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["src/__generated__/"]),
  // A component's markup is one level of abstraction, so it may run longer (RULE73).
  maxLinesPerFunctionConfig(50, 170),
  // A build may leave time off out: only the module list names it.
  optionalModuleConfig({
    id: "timeOff",
    schema: "../{api,module-*}/src/**/*.graphql",
    moduleSdl: "../module-time-off/**",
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
    rules: { "no-restricted-imports": ["error", { paths: APOLLO_HOOKS }] },
  },
  {
    // A build may run without a module: only the module list imports a module's package.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/modules.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: APOLLO_HOOKS,
          patterns: [
            {
              group: ["@broccoli/module-*"],
              message:
                "Only src/modules.ts imports a module; take its parts through an extension point.",
            },
          ],
        },
      ],
    },
  },
  cacheWritesConfig({ folder: "src", ignores: ["src/apollo/**"] }),
  webDocumentsConfig({ folder: "src", schema: CORE_SCHEMA }),
);
