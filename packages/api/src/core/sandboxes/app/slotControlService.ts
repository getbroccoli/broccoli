import { createHash } from "node:crypto";
import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import { type Orm, sql, type Transact } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  isOwnSite,
  type MigrationClaim,
  type MigrationReceipt,
  type ReportedMigrations,
  runHostOrigin,
  type SandboxBuild,
  type SandboxRunFailure,
  SandboxRunnerImageMismatch,
  type SandboxRunState,
  type SandboxSlot,
  type SitePolicy,
} from "../domain";
import type { ModulePackageCatalog, SandboxDatabases } from "../ports";
import { runBuildMatchesImage } from "./sandboxBuilds";
import {
  claimRunWithWitness,
  recordMigrationWitness,
  witnessAfterReady,
} from "./sandboxMigrationWitness";
import { createRunEnding } from "./sandboxRunEnding";
import { randomSecret, readSandboxSecrets } from "./sandboxSecrets";

/** What live tells a slot's runner over the control channel; system context only. */
export interface SlotControlService {
  /** Replaces the slot's run credential; an image-bound claim needs fresh Ready before opening. */
  claim(
    ctx: SecurityContext,
    slot: SandboxSlot,
    releaseIdentity?: string,
  ): Promise<ClaimedRun | null>;
  readRunSecrets(
    ctx: SecurityContext,
    credential: string,
  ): Promise<{ databaseUrl: string; sandboxKey: string } | null>;
  acknowledgeMigration(
    ctx: SecurityContext,
    credential: string,
    receipt: MigrationReceipt,
  ): Promise<boolean>;
  /**
   * Records the run's state with what its child reported of the release step, only while it is
   * live; false when the credential names no live run, or the run ended before the report.
   */
  reportRunState(
    ctx: SecurityContext,
    credential: string,
    report: (
      { state: "READY"; releaseIdentity?: string } | { state: "FAILED"; failure: SandboxRunFailure }
    ) &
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
  isSlotReady(ctx: SecurityContext, slot: SandboxSlot, signal?: AbortSignal): Promise<boolean>;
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
  migrationWitness?: MigrationClaim;
  /** Live’s absolute deadline for the trusted first handover. */
  migrationWitnessExpiresAt?: number;
  /** The run's configured origin; null serves it on the slot port. */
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
  releaseIdentity,
  runHosts,
  fixedOrigin,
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
  releaseIdentity?: string;
  /** Now; tests pass their own. */
  clock?: () => Date;
} & (
  | { runHosts?: RunHosts; fixedOrigin?: never }
  | { runHosts?: never; fixedOrigin: () => Promise<string | null> }
)): SlotControlService {
  const ending = createRunEnding({ transact, jobs, logger, clock });
  const runs = sandboxRepository(orm);
  const runByHash = async (ctx: SecurityContext, hash: string) => {
    ctx.requireSystem();
    const found = await runs.findByCredential(hash);
    return found && runBuildMatchesImage(found.run.build, releaseIdentity) ? found : null;
  };
  const runOf = (ctx: SecurityContext, credential: string) =>
    runByHash(ctx, credentialHash(credential));

  return {
    async claim(ctx, slot, runnerIdentity) {
      ctx.requireSystem();
      const current = await runs.findSlotRun(slot);
      if (current?.state !== "READY" && current?.state !== "RELEASING") return null;
      if (!runBuildMatchesImage(current.build, releaseIdentity)) {
        logger.warn({ runId: current.id, slot }, "Sandbox run image no longer matches live");
        await ending.end(current.id, "FAILED", ["RELEASING", "READY"]);
        return null;
      }
      if (!runnerMatches(current.build, releaseIdentity, runnerIdentity)) {
        logger.warn({ runId: current.id, slot }, "Sandbox runner image does not match the run");
        if (current.build.releaseIdentity) throw new SandboxRunnerImageMismatch();
        return null;
      }
      const managedOrigin = await fixedOrigin?.();
      if (managedOrigin === null) return null;
      const credential = randomSecret();
      const claimed = await claimRunWithWitness(
        { transact, clock, ending },
        current,
        credentialHash(credential),
      );
      if (!claimed) {
        return null;
      }
      const { run, sandbox, witness } = claimed;
      const origin = runHosts ? runHostOrigin(runHosts.runUrl, run.id) : (managedOrigin ?? null);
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
        migrationWitness: witness && {
          preparationGeneration: witness.preparationGeneration,
          launchGeneration: witness.launchGeneration,
        },
        migrationWitnessExpiresAt: witness?.expiresAt,
        origin,
        ownSite: runHosts !== undefined,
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

    async acknowledgeMigration(ctx, credential, receipt) {
      const hash = credentialHash(credential);
      const found = await runByHash(ctx, hash);
      if (!found || found.run.id !== receipt.runId) return false;
      const result = await recordMigrationWitness(
        transact,
        found.run.sandboxId,
        hash,
        receipt,
        clock,
      );
      if (result === "recorded")
        logger.info({ runId: receipt.runId, slot: found.run.slot }, "Sandbox migrations witnessed");
      return result !== false;
    },

    async reportRunState(ctx, credential, report) {
      const hash = credentialHash(credential);
      const found = await runByHash(ctx, hash);
      if (!found) {
        return false;
      }
      const { id: runId, sandboxId, slot } = found.run;
      const { journals, differs } = report;
      if (
        report.state === "READY" &&
        !runnerMatches(found.run.build, releaseIdentity, report.releaseIdentity)
      ) {
        return false;
      }
      const result = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        await runs.lock(sandboxId);
        // A replaced claim cannot report on the current run.
        const current = (await runs.findByCredential(hash))?.run;
        if (current?.id !== runId) return false;
        if (report.state === "READY") {
          const moved = await runs.moveRun(
            runId,
            ["RELEASING", "READY"],
            "READY",
            { releaseStep: "APPLIED", journals, differs },
            found.run.build.releaseIdentity,
          );
          if (!moved) return false;
          const witness = witnessAfterReady(current);
          if (witness) await runs.setMigrationWitness(runId, witness);
          tx.publish("sandboxes.run_ready", { runId, slot });
          return true;
        }
        return ending.endIn(tx, {
          runId,
          reason: "FAILED",
          migrations: { releaseStep: report.failure, journals, differs },
        });
      });
      if (typeof result === "boolean") return result;
      if (result && report.state === "FAILED") {
        logger.warn({ runId, failure: report.failure }, "Sandbox run failed");
        ending.logEnded([result]);
      }
      return result !== null;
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

    async isSlotReady(ctx, slot, signal) {
      ctx.requireSystem();
      signal?.throwIfAborted();
      const current = signal
        ? await orm.transaction(
            async (reader) => {
              // A locked table must not keep the application pool open after startup cancels.
              await reader.execute(sql`set local statement_timeout = '2s'`);
              signal.throwIfAborted();
              return sandboxRepository(reader).findSlotRun(slot);
            },
            { accessMode: "read only" },
          )
        : await runs.findSlotRun(slot);
      signal?.throwIfAborted();
      const ready =
        current?.state === "READY" &&
        runBuildMatchesImage(current.build, releaseIdentity) &&
        (!current.build.releaseIdentity ||
          (current.build.releaseIdentity === releaseIdentity &&
            current.attestedReleaseIdentity === releaseIdentity));
      if (!ready) return false;
      try {
        return (await fixedOrigin?.()) !== null;
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "UNAVAILABLE") return false;
        throw error;
      }
    },
  };
}

/** Legacy runs lack approval evidence. A package run still requires matching entrypoints. */
function runnerMatches(
  build: SandboxBuild,
  liveIdentity: string | undefined,
  runnerIdentity: string | undefined,
): boolean {
  if (build.releaseIdentity === undefined) {
    return (
      build.packages.length === 0 || (liveIdentity === undefined && runnerIdentity === undefined)
    );
  }
  return build.releaseIdentity === liveIdentity && liveIdentity === runnerIdentity;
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
