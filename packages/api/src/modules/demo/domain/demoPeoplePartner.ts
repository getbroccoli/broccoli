import type { Grant } from "@getbroccoli/sdk/security";

/** The demo People Partner profile's stable key: fixed, so a re-prepared demo and every test agree. */
export const DEMO_PEOPLE_PARTNER_KEY = "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e70";

/**
 * The profile the demo's HR person holds: everyone's time off, which she books and manages, and
 * nothing else, so an agent can check that scope without Admin's rights.
 */
export const DEMO_PEOPLE_PARTNER = {
  key: DEMO_PEOPLE_PARTNER_KEY,
  label: "People Partner",
  description: "Books and manages time off for everyone, as HR does.",
  grants: [
    {
      key: "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e71",
      object: "time_off",
      actions: ["read", "delete"],
      scope: "all",
    },
    {
      key: "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e72",
      object: "time_off",
      actions: ["create"],
      scope: "all",
      fields: "*",
    },
    {
      key: "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e73",
      object: "time_off",
      actions: ["update"],
      scope: "all",
      fields: "*",
    },
  ] satisfies readonly Grant[],
};
