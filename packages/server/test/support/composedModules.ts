import { startServersWith } from "@broccoli/api/testing";

import { optionalModules } from "../../src/modules";
import { exampleFieldsModule } from "./exampleFieldsModule";

startServersWith([...optionalModules({ timeOff: true }), exampleFieldsModule()]);
