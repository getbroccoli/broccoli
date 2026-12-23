import {
  apolloHooksConfig,
  cacheWritesConfig,
  fetchPolicyConfig,
  eslintConfig,
  maxLinesPerFunctionConfig,
  webDocumentsConfig,
} from "@getbroccoli/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";

// importRules.json refuses every workspace package: the app and modules build on the SDK.
export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["src/__generated__/", "codegen/dist"]),
  // A component's markup is one level of abstraction, so it may run longer (RULE73).
  maxLinesPerFunctionConfig(50, 170),
  { files: ["**/*.{ts,tsx}"], extends: [reactHooks.configs.flat.recommended] },
  {
    rules: {
      "no-restricted-imports": [
        "error",
        // `shadcn add` sometimes writes this import (and adds an unrelated `cn` package).
        { paths: [{ name: "cn", message: 'Import cn from "./class-names".' }] },
      ],
    },
  },
  {
    // Named by their tool: the shadcn CLI writes kebab-case.
    files: ["src/ui/*.tsx", "src/ui/class-names.ts"],
    rules: {
      "check-file/filename-naming-convention": "off",
    },
  },
  // data/ implements the helpers the rest of the SDK, the app and modules use.
  apolloHooksConfig({ folder: "src", ignores: ["src/data/**"] }),
  cacheWritesConfig({ folder: "src", ignores: ["src/data/**"] }),
  fetchPolicyConfig({ folder: "src" }),
  // The core schema, as the SDK's codegen reads it.
  webDocumentsConfig({ folder: "src", schema: "../api/src/**/*.graphql" }),
);
