import {
  eslintConfig,
  maxLinesPerFunctionConfig,
  moduleIdConfig,
  mutationPayloadsConfig,
} from "@getbroccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  eslintConfig(import.meta.dirname),
  mutationPayloadsConfig(),
  maxLinesPerFunctionConfig(50),
  // A build may leave time off out: the API's code never names it.
  moduleIdConfig({ ids: ["timeOff"] }),
);
