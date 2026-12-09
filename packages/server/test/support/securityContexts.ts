import { assembledContexts, registerTestModule } from "@getbroccoli/api/testing";
import { timeOffModule, timeOffPermissions } from "@getbroccoli/module-time-off";

const TIME_OFF = { id: timeOffModule.id, permissions: timeOffPermissions };

registerTestModule(TIME_OFF);

/** The build's admin and owner with the operations its optional modules declare. */
const contexts = assembledContexts([TIME_OFF]);

export const ADMIN = contexts.ADMIN;
export const OWNER = contexts.OWNER;
