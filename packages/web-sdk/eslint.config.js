import { eslintConfig, webCodeConfig } from "@getbroccoli/config/eslint";
import { defineConfig, globalIgnores } from "eslint/config";

// importRules.json refuses every workspace package: the app and modules build on the SDK.
export default defineConfig(
  eslintConfig(import.meta.dirname),
  globalIgnores(["src/__generated__/", "codegen/dist"]),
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
  webCodeConfig({
    folder: "src",
    // The core schema, as the SDK's codegen reads it.
    schema: "../api/src/**/*.graphql",
    apolloHooks: ["src/data/**"],
    cacheWriters: ["src/data/**"],
  }),
);
