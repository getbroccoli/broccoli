import { eslintConfig, moduleIdConfig, mutationPayloadsConfig } from "@getbroccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  eslintConfig(import.meta.dirname),
  mutationPayloadsConfig(),
  // A build may leave time off out: the API's code never names it.
  moduleIdConfig({ ids: ["timeOff"] }),
);
