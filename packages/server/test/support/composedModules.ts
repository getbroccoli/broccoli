import { startServersWith } from "@broccoli/api/testing";

import { ENABLED_MODULES } from "../../src/enabledModules";
import { optionalModules } from "../../src/modules";

// Every test server starts with the modules this build runs, as `main.ts` composes them.
startServersWith(optionalModules(ENABLED_MODULES));
