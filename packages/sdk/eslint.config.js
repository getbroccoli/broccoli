import { eslintConfig } from "@getbroccoli/config/eslint";

// importRules.json refuses the API, modules and the SDK's own package name: they build on it.
export default eslintConfig(import.meta.dirname);
