import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type ModuleBuild,
  moduleBuildsRepository,
  sandboxRepository,
  type StoredSandbox,
  type StoredSandboxRun,
} from "../db";
import {
  guidanceOf,
  publishOutcomeOf,
  requireSandboxCaller,
  SANDBOX_NOT_FOUND,
  sandboxesShownTo,
  type SandboxBuild,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  type StartingData,
} from "../domain";
import {
  type BuildPackageEntry,
  RUN_IMAGE_CHANGED,
  runBuildMatchesImage,
  type SandboxBuilds,
} from "./sandboxBuilds";
import type { LastPublish, SandboxStatus } from "./sandboxService";

/** The owner's view of sandboxes in Settings: every sandbox the caller may see. */
export interface SandboxOverview {
  /** The sandboxes the caller may see, newest use first. */
  overview(ctx: SecurityContext): Promise<SandboxesOverview>;
  /** One sandbox as the overview lists it. */
  read(ctx: SecurityContext, sandboxId: string): Promise<SandboxSummary>;
}

export interface SandboxesOverview {
  items: SandboxSummary[];
}

/** A stored sandbox as the owner sees it: its build, newest run and creator. */
export interface SandboxSummary {
  id: string;
  name: string;
  slot: SandboxSlot;
  startingData: StartingData;
  release: string;
  releaseIdentity?: string;
  packages: BuildPackageEntry[];
  /** The build digest the agent marked ready, or null; with its note and time. */
  readyDigest: string | null;
  readyNote: string | null;
  readyAt: Date | null;
  /** The creator's name, or their email when they have none. */
  createdBy: string;
  /** The user who created it, for naming them by the employee they are linked to. */
  createdByUserId: string;
  createdByAgent: boolean;
  lastUsedAt: Date;
  run: {
    id: string;
    state: SandboxRunState;
    endReason: SandboxEndReason | null;
    startedAt: Date;
    endedAt: Date | null;
  } | null;
}

/** The slots this installation serves, and when each runner last called live. */
export interface SlotRunners {
  composed: readonly SandboxSlot[];
  lastContactAt(slot: SandboxSlot): Date | null;
}

interface OverviewDependencies {
  orm: Orm;
  releaseIdentity?: string;
  clock: () => Date;
  builds: SandboxBuilds;
}

export function createSandboxOverview(live: OverviewDependencies): SandboxOverview {
  const { orm } = live;
  return {
    async overview(ctx) {
      requireSandboxCaller(ctx);
      const shown = await sandboxRepository(orm).listSandboxes(sandboxesShownTo(ctx));
      return { items: await summariesOf(live, shown) };
    },

    async read(ctx, sandboxId) {
      requireSandboxCaller(ctx);
      const id = parseUuid(sandboxId);
      const shown = id
        ? await sandboxRepository(orm).listSandboxes({ ...sandboxesShownTo(ctx), sandboxId: id })
        : [];
      const [summary] = await summariesOf(live, shown);
      if (!summary) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
      return summary;
    },
  };
}

/** Each sandbox's status: its build's packages and its live, else latest, run. */
export async function statusesOf(
  {
    orm,
    builds,
    releaseIdentity,
  }: Pick<OverviewDependencies, "orm" | "builds" | "releaseIdentity">,
  shown: readonly StoredSandbox[],
): Promise<SandboxStatus[]> {
  const runs = new Map(
    (await sandboxRepository(orm).findCurrentRuns(shown.map(({ id }) => id))).map((run) => [
      run.sandboxId,
      run,
    ]),
  );
  const attempts = new Map(
    (await moduleBuildsRepository(orm).latestForSandboxes(shown.map(({ id }) => id))).map(
      ({ sandboxId, attempt }) => [sandboxId, attempt],
    ),
  );
  const selected = shown.map((sandbox) => {
    const run = runs.get(sandbox.id);
    return { sandbox, run, build: run?.build ?? sandbox.build };
  });
  const entries = await builds.entriesOf(orm, [
    ...new Set(selected.flatMap(({ build }) => build.packages)),
  ]);
  return selected.map(({ sandbox, run, build }) => ({
    sandboxId: sandbox.id,
    name: sandbox.name,
    startingData: sandbox.startingData,
    lastUsedAt: sandbox.lastUsedAt,
    build: {
      release: build.release,
      releaseIdentity: build.releaseIdentity,
      packages: build.packages.map((digest) => entries.find((entry) => entry.digest === digest)!),
    },
    buildDigest: run?.buildDigest ?? sandbox.buildDigest,
    readyDigest: sandbox.readyDigest,
    lastPublish: lastPublishOf(attempts.get(sandbox.id)),
    run: run ? runStatusOf(run, build, releaseIdentity) : null,
  }));
}

function lastPublishOf(attempt: ModuleBuild | undefined): LastPublish | null {
  if (!attempt) return null;
  const { phase, failure, failedMigration } = attempt;
  return {
    outcome: publishOutcomeOf(attempt),
    module: attempt.module,
    version: attempt.version,
    buildDigest: attempt.buildDigest,
    failure: phase === "RELEASE_FAILED" ? failure : null,
    failedMigration:
      phase === "RELEASE_FAILED" && failedMigration
        ? { moduleId: failedMigration.moduleId, migrations: failedMigration.migrations }
        : null,
    refusal: phase === "RELEASE_REFUSED" ? failure : null,
    requestedAt: attempt.releaseRequestedAt,
  };
}

function runStatusOf(
  run: StoredSandboxRun,
  build: SandboxBuild,
  releaseIdentity: string | undefined,
): NonNullable<SandboxStatus["run"]> {
  return {
    runId: run.id,
    state: run.state,
    endReason: run.endReason,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    migrations:
      run.migrations?.migrationPlanTooLarge || run.migrations?.packageArchivesTooLarge
        ? { releaseStep: run.migrations.releaseStep }
        : run.migrations,
    startingDatabase: run.startingDatabase,
    guidance:
      run.state === "READY" && !runBuildMatchesImage(build, releaseIdentity)
        ? RUN_IMAGE_CHANGED
        : (guidanceOf(run.migrations) ?? changedMigrationGuidance(run)),
  };
}

/** Why the preview's test data was or will be reset: a migration that already ran changed. */
function changedMigrationGuidance(run: StoredSandboxRun): string | null {
  if (run.startingDatabase === "FRESH_DATABASE_AFTER_CHANGED_MIGRATION")
    return `Test data was reset because a migration that already ran has changed. ${ADD_MIGRATIONS}`;
  if (
    run.startingDatabase === "KEPT_DATABASE" &&
    run.migrations?.releaseStep === "APPLIED_MIGRATION_DIFFERS"
  )
    return `A migration that already ran on the kept test data has changed, so Broccoli restarts the preview on fresh data within a minute. ${ADD_MIGRATIONS}`;
  return null;
}

const ADD_MIGRATIONS = "Add a new migration instead of editing one that ran.";

async function summariesOf(
  live: OverviewDependencies,
  shown: readonly StoredSandbox[],
): Promise<SandboxSummary[]> {
  const statuses = await statusesOf(live, shown);
  const creators = await sandboxRepository(live.orm).findCreators([
    ...new Set(shown.map(({ createdBy }) => createdBy)),
  ]);
  return shown.map((sandbox, index) => {
    const { build, run } = statuses[index]!;
    const creator = creators.find(({ id }) => id === sandbox.createdBy);
    return {
      id: sandbox.id,
      name: sandbox.name,
      slot: sandbox.slot,
      startingData: sandbox.startingData,
      release: build.release,
      releaseIdentity: build.releaseIdentity,
      packages: build.packages,
      readyDigest: sandbox.readyDigest,
      readyNote: sandbox.readyNote,
      readyAt: sandbox.readyAt,
      createdBy: personName(creator),
      createdByUserId: sandbox.createdBy,
      createdByAgent: sandbox.slot === "AGENT",
      lastUsedAt: sandbox.lastUsedAt,
      run: run && {
        id: run.runId,
        state: run.state,
        endReason: run.endReason,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
      },
    };
  });
}

/** How Settings names a person: their name, or their email when they have none. */
function personName(person: { name: string; email: string } | undefined): string {
  return person?.name || (person?.email ?? "");
}
