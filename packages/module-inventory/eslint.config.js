import {
  cacheWritesConfig,
  fetchPolicyConfig,
  eslintConfig,
  maxLinesPerFunctionConfig,
  webDocumentsConfig,
} from "@getbroccoli/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";

// Inventory's screens read the API's core schema and add no SDL of their own.
const CORE_SCHEMA = "node_modules/@getbroccoli/api/schema.gen.graphql";

// importRules.json keeps src/ and web/ apart and limits web/ to the web SDK, React and the QR encoder.
export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["web/__generated__/"]),
  // A component's markup is one level of abstraction, so it may run longer (RULE73).
  // The server files already exceed it and this change does not rewrite them.
  maxLinesPerFunctionConfig(50, 170),
  { files: ["src/**/*.{ts,tsx}"], rules: { "broccoli/max-lines-per-function": "off" } },
  { files: ["web/**/*.{ts,tsx}"], extends: [reactHooks.configs.flat.recommended] },
  cacheWritesConfig({ folder: "web" }),
  fetchPolicyConfig({ folder: "web" }),
  webDocumentsConfig({ folder: "web", schema: CORE_SCHEMA }),
);
