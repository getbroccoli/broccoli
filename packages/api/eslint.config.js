import {
  eslintConfig,
  maxLinesPerFunctionConfig,
  moduleIdConfig,
  mutationPayloadsConfig,
} from "@broccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  eslintConfig(import.meta.dirname),
  mutationPayloadsConfig(),
  maxLinesPerFunctionConfig(50),
  // A build may leave time off out: the API's code never names it.
  moduleIdConfig({
    id: "timeOff",
    // Agent token tests name a real area as sample scope, to prove what a token reaches.
    ignores: ["src/core/agentAccess/**/*.test.ts"],
  }),
  // The test seed kit lists one method per module's fixtures in one place, so it grows with them.
  {
    files: ["test/support/testSeed.ts"],
    rules: {
      "max-lines": ["error", { max: 350, skipBlankLines: true, skipComments: true }],
    },
  },
  // The composition roots: one line per service they start and module they wire.
  {
    files: ["src/core/server.ts", "src/modules/index.ts"],
    rules: {
      "max-lines": ["error", { max: 350, skipBlankLines: true, skipComments: true }],
    },
  },
  // A service's contract tests grow one behaviour per test, in the service's own file.
  {
    files: ["src/core/agentAccess/app/*.int.test.ts"],
    rules: {
      "max-lines": ["error", { max: 350, skipBlankLines: true, skipComments: true }],
    },
  },
);
