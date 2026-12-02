import {
  eslintConfig,
  maxLinesPerFunctionConfig,
  mutationPayloadsConfig,
  optionalModuleConfig,
} from "@broccoli/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  eslintConfig(import.meta.dirname),
  mutationPayloadsConfig(),
  maxLinesPerFunctionConfig(50),
  // A build may leave time off out: only its own code and the module composition name it.
  optionalModuleConfig({
    id: "timeOff",
    folder: "src/modules/timeOff/**",
    entryPoints: ["src/modules/index.ts", "src/modules/enabledModules.ts"],
  }),
);
