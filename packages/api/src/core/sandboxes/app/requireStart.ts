import { randomUUID } from "node:crypto";
import { ApplicationError } from "@broccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@broccoli/sdk/security";

import type { StoredSandbox, StoredSandboxRun } from "../db";
import { buildDigest, type SandboxBuild, type SandboxSlot, type StartingData } from "../domain";

// shortcut: the start rules until the sandbox use cases own start's authority; then this maps to theirs.
/** The refusals of a start, in order; the starting user, and their agent connection in the agent slot. */
export function requireStart(
  ctx: SecurityContext,
  { slot, startingData }: { slot: SandboxSlot; startingData: StartingData },
): { userId: string; agentConnectionId: string | null } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (!ctx.user) {
    throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
  }
  if (slot === "PEOPLE" && ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only people can start a sandbox in the people slot.");
  }
  if (slot === "AGENT") {
    if (!ctx.agentConnection) {
      throw new ApplicationError(
        "FORBIDDEN",
        "Only an agent can start a sandbox in the agent slot.",
      );
    }
    requireAgentWriteScope(ctx);
  }
  if (startingData !== "DEMO_DATA") {
    throw new ApplicationError("UNAVAILABLE", "Only demo data is available as starting data.");
  }
  return { userId: ctx.user.userId, agentConnectionId: ctx.agentConnection?.id ?? null };
}

/** A new sandbox on live's release, and its first run, waiting for prepare. */
export function newSandbox(
  input: {
    name: string;
    slot: SandboxSlot;
    startingData: StartingData;
    release: string;
    userId: string;
    agentConnectionId: string | null;
  },
  { secrets, now }: { secrets: string; now: Date },
): { sandbox: StoredSandbox; run: StoredSandboxRun } {
  const build: SandboxBuild = { release: input.release, packages: [] };
  const digest = buildDigest(build);
  const sandboxId = randomUUID();
  return {
    sandbox: {
      id: sandboxId,
      name: input.name,
      createdBy: input.userId,
      slot: input.slot,
      build,
      buildDigest: digest,
      startingData: input.startingData,
      secrets,
      preparedAt: null,
      lastUsedAt: now,
    },
    run: {
      id: randomUUID(),
      sandboxId,
      slot: input.slot,
      startedBy: input.userId,
      viaAgentConnection: input.agentConnectionId,
      build,
      buildDigest: digest,
      state: "PREPARING",
      credentialHash: null,
      migrations: null,
      startedAt: now,
      endedAt: null,
      endReason: null,
    },
  };
}
