import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";

export const EXAMPLE_PROFILES: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  "example.DISPATCHER": {
    builtIn: false,
    label: "Dispatcher",
    description: "Plans jobs.",
    grants: [],
    operations: [],
  },
};
