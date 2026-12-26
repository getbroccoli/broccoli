import {
  eslintConfig,
  moduleIdConfig,
  mutationPayloadsConfig,
  restrictedSyntax,
} from "@getbroccoli/config/eslint";
import { defineConfig } from "eslint/config";

// RULE22 in docs/code-quality.md.
const UNLIMITED_BODY_READ = {
  selector:
    "CallExpression[arguments.length=0][callee.property.name=/^(arrayBuffer|blob|bytes|json|text)$/]",
  message: "Read an outside answer with fetchJson, fetchBytes or readText, which limit its size.",
};

export default defineConfig(
  eslintConfig(import.meta.dirname),
  mutationPayloadsConfig(),
  // A build may leave time off out: the API's code never names it.
  moduleIdConfig({ ids: ["timeOff"] }),
  {
    files: ["src/integrations/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.email.ts"],
    rules: { "no-restricted-syntax": restrictedSyntax(UNLIMITED_BODY_READ) },
  },
);
