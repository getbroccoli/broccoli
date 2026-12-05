import { createHash } from "node:crypto";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  isOwnSite,
  runHostOrigin,
  type SandboxBuild,
  type SandboxRunFailure,
  type SandboxRunState,
  type SandboxSlot,
  type SitePolicy,
} from "../domain";
import type { SandboxDatabases } from "../ports";
import { randomSecret, readSandboxSecrets } from "./sandboxSecrets";
import type { SandboxService } from "./sandboxService";

/** What live tells a slot's runner over the control channel; system context only. */
export interface SlotControlService {
  /** Gives the slot's released or ready run a new credential, which replaces any earlier one. */
  claim(ctx: SecurityContext, slot: "AGENT"): Promise<ClaimedRun | null>;
  readRunSecrets(
    ctx: SecurityContext,
    credential: string,
  ): Promise<{ databaseUrl: string; sandboxKey: string } | null>;
  /** False when the credential names no live run, or the run ended before the report. */
  reportRunState(
    ctx: SecurityContext,
    credential: string,
    report: { state: "READY" } | { state: "FAILED"; failure: SandboxRunFailure },
  ): Promise<boolean>;
  readRunState(
    ctx: SecurityContext,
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
  /** The run's own origin, from configuration and the run id; null serves it on the slot port. */
  origin: string | null;
  /** True only when `origin` is a site of its own. */
  ownSite: boolean;
}

/** The slot's run hosts: `runUrl` is `https://*.<parent>`, each run's host a site apart from live's. */
export interface RunHosts {
  runUrl: string;
  liveUrl: string;
  sites: SitePolicy;
}

export function createSlotControlService({
  orm,
  transact,
  secretBox,
  databases,
  sandboxes,
  logger,
  runHosts,
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  databases: SandboxDatabases;
  sandboxes: Pick<SandboxService, "end">;
  logger: Logger;
  /** Unset serves every run on the slot port. */
  runHosts?: RunHosts;
}): SlotControlService {
  const runs = sandboxRepository(orm);
  const runOf = (ctx: SecurityContext, credential: string) => {
    ctx.requireSystem();
    return runs.findByCredential(credentialHash(credential));
  };

  return {
    async claim(ctx, slot) {
      ctx.requireSystem();
      const credential = randomSecret();
      const claimed = await runs.claimRun(slot, credentialHash(credential));
      if (!claimed) {
        return null;
      }
      const { run, sandbox } = claimed;
      const origin = runHosts ? runHostOrigin(runHosts.runUrl, run.id) : null;
      if (runHosts && origin !== null && !isOwnSite(origin, runHosts.liveUrl, runHosts.sites)) {
        logger.warn(
          { runId: run.id, failure: "START_FAILED" },
          "Sandbox run host isn't a site of its own",
        );
        await sandboxes.end(PrincipalSecurityContext.system(), { runId: run.id, reason: "FAILED" });
        return null;
      }
      return {
        id: run.id,
        sandboxId: sandbox.id,
        name: sandbox.name,
        build: run.build,
        credential,
        origin,
        ownSite: origin !== null,
      };
    },

    async readRunSecrets(ctx, credential) {
      const found = await runOf(ctx, credential);
      if (!found) {
        return null;
      }
      const { databasePassword, sandboxKey } = readSandboxSecrets(secretBox, found.sandbox.secrets);
      return { databaseUrl: databases.roleUrl(found.sandbox.id, databasePassword), sandboxKey };
    },

    async reportRunState(ctx, credential, report) {
      const found = await runOf(ctx, credential);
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

    async readRunState(ctx, credential) {
      const found = await runOf(ctx, credential);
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
