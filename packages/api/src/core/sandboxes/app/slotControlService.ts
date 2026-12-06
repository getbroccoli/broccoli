import { createHash } from "node:crypto";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  isOwnSite,
  type ReportedMigrations,
  runHostOrigin,
  type SandboxBuild,
  type SandboxRunFailure,
  type SandboxRunState,
  type SandboxSlot,
  type SitePolicy,
} from "../domain";
import type { ModulePackageCatalog, SandboxDatabases } from "../ports";
import { createRunEnding } from "./sandboxRunEnding";
import { randomSecret, readSandboxSecrets } from "./sandboxSecrets";

/** What live tells a slot's runner over the control channel; system context only. */
export interface SlotControlService {
  /** Gives the slot's released or ready run a new credential, which replaces any earlier one. */
  claim(ctx: SecurityContext, slot: SandboxSlot): Promise<ClaimedRun | null>;
  readRunSecrets(
    ctx: SecurityContext,
    credential: string,
  ): Promise<{ databaseUrl: string; sandboxKey: string } | null>;
  /**
   * Records the run's state with what its child reported of the release step, only while it is
   * live; false when the credential names no live run, or the run ended before the report.
   */
  reportRunState(
    ctx: SecurityContext,
    credential: string,
    report: ({ state: "READY" } | { state: "FAILED"; failure: SandboxRunFailure }) &
      ReportedMigrations,
  ): Promise<boolean>;
  /**
   * The stored bytes of a package in the run's own build, rechecking the run is live once they are
   * read, so a run that ended meanwhile gets none.
   */
  readRunPackage(ctx: SecurityContext, credential: string, digest: string): Promise<RunPackageRead>;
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
  /** The slot the run belongs to, which the runner checks against its own. */
  slot: SandboxSlot;
  sandboxId: string;
  name: string;
  build: SandboxBuild;
  credential: string;
  /** The run's own origin, from configuration and the run id; null serves it on the slot port. */
  origin: string | null;
  /** True only when `origin` is a site of its own. */
  ownSite: boolean;
  /** The packages of `build`, in its order, which the runner fetches by digest. */
  packages: { moduleId: string; version: string; digest: string }[];
}

/** A runner's package fetch: the bytes, or why it gets none. */
export type RunPackageRead =
  | { outcome: "PACKAGE_SENT"; bytes: Buffer }
  | { outcome: "NOT_IN_RUN_BUILD" }
  | { outcome: "NO_LIVE_RUN" };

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
  packages,
  jobs,
  logger,
  runHosts,
  clock = () => new Date(),
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  databases: SandboxDatabases;
  /** The stored module packages builds name. */
  packages: ModulePackageCatalog;
  jobs: JobQueue;
  logger: Logger;
  /** Unset serves every run on the slot port. */
  runHosts?: RunHosts;
  /** Now; tests pass their own. */
  clock?: () => Date;
}): SlotControlService {
  const ending = createRunEnding({ transact, jobs, logger, clock });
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
        await ending.end(run.id, "FAILED");
        return null;
      }
      return {
        id: run.id,
        slot: run.slot,
        sandboxId: sandbox.id,
        name: sandbox.name,
        build: run.build,
        credential,
        origin,
        ownSite: origin !== null,
        packages: await packagesOf(packages, orm, run.build),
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
      const { id: runId, sandboxId, slot } = found.run;
      const { journals, differs } = report;
      if (report.state === "READY") {
        const migrations = { releaseStep: "APPLIED" as const, journals, differs };
        // False when an end came first, so the runner never opens an ended run.
        return transact(async (tx) => {
          const runs = sandboxRepository(tx);
          await runs.lock(sandboxId);
          const moved = await runs.moveRun(runId, ["RELEASING", "READY"], "READY", migrations);
          if (moved) tx.publish("sandboxes.run_ready", { runId, slot });
          return moved;
        });
      }
      logger.warn({ runId, failure: report.failure }, "Sandbox run failed");
      const migrations = { releaseStep: report.failure, journals, differs };
      const ended = await transact(async (tx) => {
        await sandboxRepository(tx).lock(sandboxId);
        return ending.endIn(tx, { runId, reason: "FAILED", migrations });
      });
      ending.logEnded([ended]);
      // False when an end came first, as for a late ready report.
      return ended !== null;
    },

    async readRunPackage(ctx, credential, digest) {
      const found = await runOf(ctx, credential);
      if (!found) return { outcome: "NO_LIVE_RUN" };
      if (!found.run.build.packages.includes(digest)) return { outcome: "NOT_IN_RUN_BUILD" };
      const bytes = await packages.readBytes(orm, digest);
      if ((await runOf(ctx, credential))?.run.id !== found.run.id)
        return { outcome: "NO_LIVE_RUN" };
      return bytes ? { outcome: "PACKAGE_SENT", bytes } : { outcome: "NOT_IN_RUN_BUILD" };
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

/** The build's packages as the runner fetches them; packages are never deleted, so each is stored. */
async function packagesOf(
  catalog: ModulePackageCatalog,
  orm: Orm,
  build: SandboxBuild,
): Promise<ClaimedRun["packages"]> {
  const stored = await catalog.findByDigests(orm, build.packages);
  return build.packages.map((digest) => {
    const found = stored.find((entry) => entry.digest === digest);
    if (!found) throw new Error(`The build names a package that isn't stored: ${digest}`);
    return { moduleId: found.module, version: found.version, digest };
  });
}

function credentialHash(credential: string): string {
  return createHash("sha256").update(credential).digest("hex");
}
