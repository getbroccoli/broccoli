import { createHash } from "node:crypto";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  type SandboxBuild,
  type SandboxRunFailure,
  type SandboxRunState,
  type SandboxSlot,
  type SandboxUrls,
  slotOrigin,
} from "../domain";
import type { SandboxDatabases } from "../ports";
import { randomSecret, readSandboxSecrets } from "./sandboxSecrets";
import type { SandboxService } from "./sandboxService";

/**
 * What live tells a slot's runner over the control channel; system context only. A run credential
 * names a run only in its own slot, so one slot's runner never reaches the other's run.
 */
export interface SlotControlService {
  /** Gives the slot's released or ready run a new credential, which replaces any earlier one. */
  claim(ctx: SecurityContext, slot: SandboxSlot): Promise<ClaimedRun | null>;
  readRunSecrets(
    ctx: SecurityContext,
    slot: SandboxSlot,
    credential: string,
  ): Promise<{ databaseUrl: string; sandboxKey: string } | null>;
  /** False when the credential names no live run of the slot, or the run ended before the report. */
  reportRunState(
    ctx: SecurityContext,
    slot: SandboxSlot,
    credential: string,
    report: { state: "READY" } | { state: "FAILED"; failure: SandboxRunFailure },
  ): Promise<boolean>;
  readRunState(
    ctx: SecurityContext,
    slot: SandboxSlot,
    credential: string,
  ): Promise<{ state: SandboxRunState } | null>;
  /** True when the slot's live run is ready, so its browser port may open. */
  isSlotReady(ctx: SecurityContext, slot: SandboxSlot): Promise<boolean>;
}

/** A run handed to a runner, with the credential it uses for every later call. */
export interface ClaimedRun {
  id: string;
  sandboxId: string;
  name: string;
  build: SandboxBuild;
  credential: string;
  slot: SandboxSlot;
  /** The origin browsers use for the slot when live's configuration fixes it; null takes it from each request. */
  origin: string | null;
}

export function createSlotControlService({
  orm,
  transact,
  secretBox,
  databases,
  sandboxes,
  logger,
  sandboxUrls,
  publicUrl,
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  databases: SandboxDatabases;
  sandboxes: Pick<SandboxService, "end">;
  logger: Logger;
  sandboxUrls: SandboxUrls;
  /** `SELF_HOSTED_PUBLIC_URL`; without it or the slot's address, the child takes its origin from each request. */
  publicUrl?: string;
}): SlotControlService {
  const runs = sandboxRepository(orm);
  const runOf = (ctx: SecurityContext, slot: SandboxSlot, credential: string) => {
    ctx.requireSystem();
    return runs.findByCredential(slot, credentialHash(credential));
  };
  // From configuration only, never a request, so no Host header picks the child's origin.
  const originOf = (slot: SandboxSlot) =>
    sandboxUrls[slot] ?? (publicUrl === undefined ? null : slotOrigin(publicUrl, slot));

  return {
    async claim(ctx, slot) {
      ctx.requireSystem();
      const credential = randomSecret();
      const claimed = await runs.claimRun(slot, credentialHash(credential));
      if (!claimed) {
        return null;
      }
      const { run, sandbox } = claimed;
      return {
        id: run.id,
        sandboxId: sandbox.id,
        name: sandbox.name,
        build: run.build,
        credential,
        slot,
        origin: originOf(slot),
      };
    },

    async readRunSecrets(ctx, slot, credential) {
      const found = await runOf(ctx, slot, credential);
      if (!found) {
        return null;
      }
      const { databasePassword, sandboxKey } = readSandboxSecrets(secretBox, found.sandbox.secrets);
      return { databaseUrl: databases.roleUrl(found.sandbox.id, databasePassword), sandboxKey };
    },

    async reportRunState(ctx, slot, credential, report) {
      const found = await runOf(ctx, slot, credential);
      if (!found) {
        return false;
      }
      const runId = found.run.id;
      if (report.state === "READY") {
        // False when an end came first, so the runner never opens an ended run.
        return transact(async (tx) => {
          const moved = await sandboxRepository(tx).moveRun(runId, ["RELEASING", "READY"], "READY");
          if (moved) tx.publish("sandboxes.run_ready", { runId, slot: found.run.slot });
          return moved;
        });
      }
      logger.warn({ runId, failure: report.failure }, "Sandbox run failed");
      await sandboxes.end(PrincipalSecurityContext.system(), { runId, reason: "FAILED" });
      return true;
    },

    async readRunState(ctx, slot, credential) {
      const found = await runOf(ctx, slot, credential);
      return found && { state: found.run.state };
    },

    async isSlotReady(ctx, slot) {
      ctx.requireSystem();
      return (await runs.findSlotRun(slot))?.state === "READY";
    },
  };
}

function credentialHash(credential: string): string {
  return createHash("sha256").update(credential).digest("hex");
}
