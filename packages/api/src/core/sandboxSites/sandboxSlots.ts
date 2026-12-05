/** The slots a sandbox runs in: one for agents, one for people (not available yet). */
export const SANDBOX_SLOTS = ["AGENT", "PEOPLE"] as const;
export type SandboxSlot = (typeof SANDBOX_SLOTS)[number];
