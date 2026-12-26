import { moduleConfig, restrictedSyntax } from "@getbroccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  // importRules.json keeps src/ and web/ apart and limits what web/ may import.
  moduleConfig(import.meta.dirname),
  {
    // Only checks open this fixture's page, so it has no copy file (RULE36).
    files: ["web/**/*.tsx"],
    rules: { "no-restricted-syntax": restrictedSyntax() },
  },
);
