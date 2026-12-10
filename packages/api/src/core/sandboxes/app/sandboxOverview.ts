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
  configuredSlotUrl,
  requireSandboxCaller,
  runsShareOneSite,
  SANDBOX_NOT_FOUND,
  SANDBOX_SLOTS,
  sandboxesShownTo,
  type SandboxBuild,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  type SandboxSlotReadout,
  slotOrigin,
  type SlotSites,
  slotReadout,
  type StartingData,
} from "../domain";
import {
  type BuildPackageEntry,
  RUN_IMAGE_CHANGED,
  runBuildMatchesImage,
  type SandboxBuilds,
} from "./sandboxBuilds";
import type { LastPublish, SandboxPackage, SandboxStatus } from "./sandboxService";

/** The owner's view of sandboxes in Settings: each slot's state and every sandbox the caller may see. */
export interface SandboxOverview {
  /** Every slot's state and the sandboxes, newest use first. */
  overview(ctx: SecurityContext, liveOrigin: () => Promise<string>): Promise<SandboxesOverview>;
  /** One sandbox as the overview lists it. */
  read(ctx: SecurityContext, sandboxId: string): Promise<SandboxSummary>;
}

export interface SandboxesOverview {
  /** Live's release, which every new sandbox runs. */
  release: string;
  slots: SandboxSlotStatus[];
  items: SandboxSummary[];
  /** The module packages the caller may build with, newest first. */
  packages: PackageChoice[];
}

/** A stored module package as the owner picks it for a build. */
export interface PackageChoice extends BuildPackageEntry {
  id: string;
  submittedAt: Date;
  /** Who uploaded it, by name or else email. */
  submittedBy: string;
}

/** Where a slot's runs open, and whether it can take a new sandbox now. */
export interface SandboxSlotStatus {
  slot: SandboxSlot;
  /** Live's host on the slot's port, or the slot's run URL pattern. */
  url: string;
  readout: SandboxSlotReadout;
  /** Whether the slot's runs share one browser site with each other. */
  sharedSite: boolean;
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
  /** The build digest the agent marked ready, or null. */
  readyDigest: string | null;
  /** The creator's name, or their email when they have none. */
  createdBy: string;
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
  release: string;
  releaseIdentity?: string;
  clock: () => Date;
  builds: SandboxBuilds;
  runners: SlotRunners;
  slotSites: SlotSites;
  listPackages(ctx: SecurityContext): Promise<SandboxPackage[]>;
}

export function createSandboxOverview(live: OverviewDependencies): SandboxOverview {
  const { orm, release, clock, runners, slotSites } = live;
  return {
    async overview(ctx, liveOrigin) {
      requireSandboxCaller(ctx);
      const runs = sandboxRepository(orm);
      const origin = await liveOrigin();
      const now = clock();
      const slots: SandboxSlotStatus[] = [];
      for (const slot of SANDBOX_SLOTS) {
        const composed = runners.composed.includes(slot);
        const url = availableSlotUrl(slot, origin, slotSites);
        const readout = slotReadout({
          composed: composed && url !== null,
          busy: (await runs.findSlotRun(slot)) !== null,
          lastContactAt: runners.lastContactAt(slot),
          now,
        });
        slots.push({
          slot,
          url: url ?? slotOrigin(origin, slot),
          readout,
          sharedSite: runsShareOneSite(slotSites[slot]),
        });
      }
      const shown = await runs.listSandboxes(sandboxesShownTo(ctx));
      const offered = await live.listPackages(ctx);
      return {
        release,
        slots,
        items: await summariesOf(live, shown),
        packages: await packageChoicesOf(orm, offered),
      };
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

function availableSlotUrl(slot: SandboxSlot, liveOrigin: string, sites: SlotSites): string | null {
  try {
    return configuredSlotUrl(slot, liveOrigin, sites);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "UNAVAILABLE") return null;
    throw error;
  }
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
    requestedByAgent: attempt.requestedByAgent,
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
    guidance:
      run.state === "READY" && !runBuildMatchesImage(build, releaseIdentity)
        ? RUN_IMAGE_CHANGED
        : guidanceOf(run.migrations),
  };
}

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
      createdBy: personName(creator),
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

async function packageChoicesOf(
  orm: Orm,
  offered: readonly SandboxPackage[],
): Promise<PackageChoice[]> {
  const uploaders = await sandboxRepository(orm).findCreators([
    ...new Set(offered.map(({ submittedBy }) => submittedBy.userId)),
  ]);
  return offered.map((entry) => ({
    id: entry.packageId,
    module: entry.module,
    version: entry.version,
    digest: entry.digest,
    submittedAt: entry.submittedAt,
    submittedBy: personName(uploaders.find(({ id }) => id === entry.submittedBy.userId)),
  }));
}

/** How Settings names a person: their name, or their email when they have none. */
function personName(person: { name: string; email: string } | undefined): string {
  return person?.name || (person?.email ?? "");
}
