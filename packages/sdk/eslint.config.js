import { eslintConfig } from "@broccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(eslintConfig(import.meta.dirname), {
  files: ["**/*.{js,ts}"],
  rules: {
    // The API and modules build on the SDK, never the other way round.
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["@broccoli/api", "@broccoli/api/*", "@broccoli/module-*"],
            message: "The SDK imports neither the API nor a module: they build on it.",
          },
          {
            group: ["@broccoli/sdk", "@broccoli/sdk/*"],
            message: "Import another SDK entry by its relative path, so importRules.json applies.",
          },
        ],
      },
    ],
  },
});
