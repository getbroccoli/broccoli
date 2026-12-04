import { defineModule, SDK_VERSION } from "@broccoli/sdk/module";

// Public values.
export { fleetMigrations } from "./migrations";

/**
 * The fleet: trucks and the jobs drivers drive, in the module's own tables, offered to screens
 * through the record port.
 */
export const fleetModule = defineModule({
  id: "acme.fleet",
  version: "0.1.0",
  sdkRange: SDK_VERSION,
  dependsOn: [],
  create: () => ({ name: "acme.fleet" }),
});
