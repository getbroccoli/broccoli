import { eslintConfig } from "@getbroccoli/config/eslint";
import { defineConfig } from "eslint/config";

// importRules.json keeps src/ apart from test/support and limits it to the SDK and zod.
export default defineConfig(eslintConfig(import.meta.dirname));
