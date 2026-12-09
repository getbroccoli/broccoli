import { assembledContexts, registerTestModule } from "@getbroccoli/api/testing";

import { timeOffModule, timeOffPermissions } from "../../src";

const TIME_OFF = { id: timeOffModule.id, permissions: timeOffPermissions };

registerTestModule(TIME_OFF);

/** The build's admin and owner with time off's declared operation, as the server assembles them. */
const contexts = assembledContexts([TIME_OFF]);

export const ADMIN = contexts.ADMIN;
export const OWNER = contexts.OWNER;
