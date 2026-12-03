import { migratedRun } from "@broccoli/api/testing/globalSetup";

import { ENABLED_MODULES } from "../../src/enabledModules";
import { optionalModules } from "../../src/modules";

export default migratedRun(optionalModules(ENABLED_MODULES).map(({ migrations }) => migrations));
