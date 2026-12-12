import {
  cacheWritesConfig,
  fetchPolicyConfig,
  eslintConfig,
  maxLinesPerFunctionConfig,
  mutationPayloadsConfig,
  webDocumentsConfig,
} from "@getbroccoli/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";

// Time off's SDL extends the API's core schema.
const CORE_SCHEMA = "node_modules/@getbroccoli/api/schema.gen.graphql";

// importRules.json keeps src/ and web/ apart and limits web/ to the web SDK, React and its UI libraries.
export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["web/__generated__/"]),
  mutationPayloadsConfig([CORE_SCHEMA], "web/**/*.graphql"),
  // A component's markup is one level of abstraction, so it may run longer (RULE73).
  maxLinesPerFunctionConfig(50, 170),
  { files: ["web/**/*.{ts,tsx}"], extends: [reactHooks.configs.flat.recommended] },
  cacheWritesConfig({ folder: "web" }),
  fetchPolicyConfig({ folder: "web" }),
  webDocumentsConfig({ folder: "web", schema: [CORE_SCHEMA, "src/**/*.graphql"] }),
);
