import {
  eslintConfig,
  maxLinesPerFunctionConfig,
  mutationPayloadsConfig,
} from "@broccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  eslintConfig(import.meta.dirname),
  // Time off's SDL extends the API's core schema.
  mutationPayloadsConfig(["node_modules/@broccoli/api/schema.gen.graphql"]),
  maxLinesPerFunctionConfig(50),
);
