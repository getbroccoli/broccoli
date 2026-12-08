/** Self-hosted has one slot for agents and one for people. Managed can add a second people slot. */
export const SELF_HOSTED_SANDBOX_SLOTS = ["AGENT", "PEOPLE"] as const;
export const SANDBOX_SLOTS = [...SELF_HOSTED_SANDBOX_SLOTS, "SECOND_PEOPLE"] as const;
export type SandboxSlot = (typeof SANDBOX_SLOTS)[number];

/** Each slot's browser relay port on live. */
export const SLOT_PORTS = { AGENT: 8082, PEOPLE: 8081, SECOND_PEOPLE: 8083 } as const;

export function isPeopleSlot(slot: SandboxSlot): slot is Exclude<SandboxSlot, "AGENT"> {
  return slot !== "AGENT";
}
