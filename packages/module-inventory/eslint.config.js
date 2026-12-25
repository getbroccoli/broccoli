import { moduleConfig } from "@getbroccoli/config/eslint";

// importRules.json keeps src/ and web/ apart and limits what web/ may import.
export default moduleConfig(import.meta.dirname);
