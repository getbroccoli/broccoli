import { ApplicationError } from "@broccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@broccoli/sdk/security";

import {
  configuredSlotUrl,
  isPeopleSlot,
  slotLabel,
  type SandboxSlot,
  type SlotSites,
  type StartingData,
} from "../domain";

/** Refuses an unusable slot before the operation can reserve, replace or prepare a run. */
export async function requireUsableSlot(
  {
    composedSlots,
    slotSites,
    managedOrigin,
  }: {
    composedSlots: readonly SandboxSlot[];
    slotSites: SlotSites;
    managedOrigin?: () => Promise<string | null>;
  },
  slot: SandboxSlot,
): Promise<void> {
  if (!composedSlots.includes(slot)) {
    throw new ApplicationError("UNAVAILABLE", `This installation has no ${slotLabel(slot)} slot.`);
  }
  const site = slotSites[slot];
  if (!site || !("fixedOrigin" in site)) return;
  const origin = await managedOrigin?.();
  if (!origin)
    throw new ApplicationError(
      "UNAVAILABLE",
      "The live instance hasn't been assigned an origin yet.",
    );
  configuredSlotUrl(slot, origin, slotSites);
}

/** People start in people slots. Agents with write scope start in the agent slot. */
export function requireStart(
  ctx: SecurityContext,
  { slot, startingData }: { slot: SandboxSlot; startingData: StartingData },
): { userId: string; agentConnectionId: string | null } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (!ctx.user) {
    throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
  }
  if (isPeopleSlot(slot) && ctx.agentConnection) {
    throw new ApplicationError(
      "FORBIDDEN",
      `Only people can start a sandbox in the ${slotLabel(slot)} slot.`,
    );
  }
  if (slot === "AGENT" && !ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only an agent can start a sandbox in the agent slot.");
  }
  requireAgentWriteScope(ctx);
  if (startingData !== "DEMO_DATA") {
    throw new ApplicationError("UNAVAILABLE", "Only demo data is available as starting data.");
  }
  return { userId: ctx.user.userId, agentConnectionId: ctx.agentConnection?.id ?? null };
}
