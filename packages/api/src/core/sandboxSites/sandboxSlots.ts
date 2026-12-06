/** The slots a sandbox runs in: one for agents, one for people (not available yet). */
export const SANDBOX_SLOTS = ["AGENT", "PEOPLE"] as const;
export type SandboxSlot = (typeof SANDBOX_SLOTS)[number];

/** Each slot's browser port on live's host, which live publishes. */
export const SLOT_PORTS = { AGENT: 8082, PEOPLE: 8081 } as const;
