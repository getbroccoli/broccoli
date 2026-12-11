import { ApplicationError } from "@getbroccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  configuredSlotUrl,
  SLOT_NAMES,
  type SandboxSlot,
  type SlotSites,
  type StartingData,
  supportsSandboxPackages,
  effectiveStartingData,
  supportsStartingData,
} from "../domain";
import type { LiveCopier, LiveSettingsSeed } from "../ports";

/** Where a start's live settings come from, when this installation exports them. */
interface SettingsSource {
  exportLiveSettings?: () => Promise<LiveSettingsSeed>;
  /** Absent when this installation cannot copy live's database. */
  copyLive?: LiveCopier;
}

/** Refuses a run in a slot this installation doesn't serve, which no runner would claim. */
export function requireComposed(composedSlots: readonly SandboxSlot[], slot: SandboxSlot): void {
  if (!composedSlots.includes(slot)) {
    throw new ApplicationError("UNAVAILABLE", `This installation has no ${SLOT_NAMES[slot]} slot.`);
  }
}

/**
 * Who may start in the slot: agents with write scope in the agent slot, on either supported starting
 * data.
 */
export function requireStart(
  ctx: SecurityContext,
  { startingData }: { startingData: StartingData },
): { userId: string; agentConnectionId: string | null } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (!ctx.user) {
    throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
  }
  if (!ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only an agent can start a sandbox in the agent slot.");
  }
  requireAgentWriteScope(ctx);
  if (!supportsStartingData(startingData)) {
    throw new ApplicationError(
      "UNAVAILABLE",
      "Only demo data or live settings with demo people are available as starting data.",
    );
  }
  return { userId: ctx.user.userId, agentConnectionId: ctx.agentConnection?.id ?? null };
}

/** Refuses packages on any starting data but demo data, or a full snapshot while live copy is on. */
export function requireStartingDataBuild(
  startingData: StartingData,
  packages: readonly string[],
  liveCopyOn: boolean,
): void {
  if (!supportsSandboxPackages(startingData, packages, liveCopyOn)) {
    throw new ApplicationError(
      "UNAVAILABLE",
      "Live settings with demo people require the built-in build.",
    );
  }
}

/** Refuses live settings when this installation cannot read them from live. */
export function requireSettingsExporter(live: SettingsSource, startingData: StartingData): void {
  if (startingData === "LIVE_SETTINGS_WITH_DEMO_PEOPLE" && !live.exportLiveSettings) {
    throw new ApplicationError("UNAVAILABLE", "Live settings are unavailable as starting data.");
  }
}

/** Refuses a start that must copy live when this installation cannot. */
export function requireLiveCopier(live: SettingsSource, liveCopyOn: boolean): void {
  if (liveCopyOn && !live.copyLive) {
    throw new ApplicationError("UNAVAILABLE", "Live copy isn't available on this installation.");
  }
}

/**
 * Refuses a start that would need packages, settings or a copy this installation cannot use, for
 * the starting data it would really get.
 */
export function requireStartable(
  live: SettingsSource,
  sandbox: { startingData: StartingData; build: { packages: readonly string[] } },
  liveCopyOn: boolean,
): void {
  // Packages follow the stored data: a copy the switch no longer allows takes none.
  requireStartingDataBuild(sandbox.startingData, sandbox.build.packages, liveCopyOn);
  requireSettingsExporter(live, effectiveStartingData(sandbox.startingData, liveCopyOn));
  requireLiveCopier(live, liveCopyOn);
}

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
  requireComposed(composedSlots, slot);
  const site = slotSites[slot];
  if (!site || !("fixedOrigin" in site)) return;
  const origin = await managedOrigin?.();
  if (!origin) {
    throw new ApplicationError(
      "UNAVAILABLE",
      "The live instance hasn't been assigned an origin yet.",
    );
  }
  configuredSlotUrl(slot, origin, slotSites);
}
