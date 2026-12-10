/** Self-hosted serves the agent slot only. */
export const SANDBOX_SLOTS = ["AGENT"] as const;
export type SandboxSlot = (typeof SANDBOX_SLOTS)[number];

/** Each slot's browser relay port on live. */
export const SLOT_PORTS = { AGENT: 8082 } as const;
