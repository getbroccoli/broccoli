import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";

import {
  autoPublishRepository,
  moduleBuildsRepository,
  ONE_RELEASE_IN_PROGRESS,
  sandboxRepository,
} from "../db";
import {
  changedModules,
  PreviewChangedError,
  SANDBOX_NOT_FOUND,
  type SandboxBuild,
} from "../domain";
import type { ModulePackageCatalog } from "../ports";
import { buildApprovalRefusal } from "./buildApprovalRefusal";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import { readReleasePreflight, type ReleaseCapability } from "./buildReleasePreflight";
import type { VersionPublishInput } from "./buildApprovals";

interface PublishRequest {
  owner: { userId: string };
  input: VersionPublishInput;
  /** The agent connection auto-publishing, or null for the owner's own publish. */
  agentConnectionId: string | null;
  preflight: Awaited<ReturnType<typeof readReleasePreflight>>;
  image: LiveImage;
  packages: ModulePackageCatalog;
  clock: () => Date;
}

/** One release transaction: records the attempt for the previewed run, or returns the pending one. */
export async function requestPublish(
  tx: Tx,
  { owner, input, agentConnectionId, preflight, image, packages, clock }: PublishRequest,
) {
  const byAgent = agentConnectionId !== null;
  const releases = moduleBuildsRepository(tx);
  await releases.lockReleases();
  const pending = await releases.pendingRelease();
  if (pending?.testedInRun === input.runId && pending.buildDigest === input.buildDigest) {
    return { attempt: pending, created: false };
  }
  if ("error" in preflight) throw preflight.error;
  if (preflight.refusal !== null) throw new ApplicationError("UNAVAILABLE", preflight.refusal);
  const { sandbox, run } = await lockedPreviewRun(
    tx,
    input,
    agentConnectionId === null ? null : { owner, agentConnectionId },
  );
  const live = await effectiveLiveBuildOf(tx, image);
  const refusal = await buildApprovalRefusal(tx, packages, run, live);
  if (refusal) throw conflict(refusal);
  if (pending || (await releases.pendingRevert())) throw conflict(RELEASE_IN_PROGRESS);
  const { module, version } = await changedVersion(tx, packages, run.build, live.build);
  const now = clock();
  const attempt = await releases.insertPublishAttempt({
    id: randomUUID(),
    build: { ...run.build, releaseIdentity: run.build.releaseIdentity! },
    buildDigest: run.buildDigest,
    testedInRun: run.id,
    sandboxName: sandbox.name,
    startingData: sandbox.startingData,
    startedByAgent: run.viaAgentConnection !== null,
    approvedBy: owner.userId,
    approvedAt: now,
    baseReleasedBuildId: run.baseReleasedBuildId,
    baseBuildDigest: run.baseBuildDigest!,
    module,
    version,
    requestedByAgent: byAgent,
    releaseId: randomUUID(),
    releaseRequestedBy: owner.userId,
    releaseRequestedAt: now,
  });
  tx.publish("sandboxes.version_publish_requested", {
    buildId: attempt.id,
    sandboxId: sandbox.id,
    byAgent,
  });
  return { attempt, created: true };
}

/** An auto-publish still holds under the release lock: the switch is on for its connection and the mark stands. */
async function lockedPreviewRun(
  tx: Tx,
  input: VersionPublishInput,
  auto: { owner: { userId: string }; agentConnectionId: string } | null,
) {
  if (
    auto &&
    (await autoPublishRepository(tx).lockConnectionId(auto.owner.userId)) !== auto.agentConnectionId
  ) {
    throw conflict(AUTO_PUBLISH_OFF);
  }
  const sandboxes = sandboxRepository(tx);
  const sandbox = await sandboxes.lock(input.sandboxId);
  if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
  const run = await sandboxes.findLiveRun(sandbox.id);
  if (!run || run.id !== input.runId || run.buildDigest !== input.buildDigest) {
    throw new PreviewChangedError();
  }
  if (auto && sandbox.readyDigest !== run.buildDigest) throw new PreviewChangedError();
  return { sandbox, run };
}

export function conflict(message: string) {
  return new ApplicationError("CONFLICT", message);
}

/** The modules the build changes against live, each with its version in the build. */
export async function changedVersions(
  db: Orm | Tx,
  catalog: ModulePackageCatalog,
  build: SandboxBuild,
  live: SandboxBuild,
) {
  const rows = await catalog.findByDigests(db, [...build.packages, ...live.packages]);
  const entry = (digest: string) => rows.find((row) => row.digest === digest)!;
  return changedModules(live.packages.map(entry), build.packages.map(entry)).map((module) => ({
    module,
    version: rows.find((row) => build.packages.includes(row.digest) && row.module === module)!
      .version,
  }));
}

async function changedVersion(
  tx: Tx,
  catalog: ModulePackageCatalog,
  build: SandboxBuild,
  live: SandboxBuild,
) {
  const [changed, ...others] = await changedVersions(tx, catalog, build, live);
  if (!changed || others.length > 0) throw conflict(NOT_ONE_MODULE);
  return changed;
}

export function refusalCodeOf(error: unknown) {
  if (error instanceof PreviewChangedError) return error.code;
  return error instanceof ApplicationError &&
    (error.code === "CONFLICT" || error.code === "UNAVAILABLE")
    ? error.code
    : null;
}

const NOT_ONE_MODULE = "This preview doesn’t change exactly one module.";
const AUTO_PUBLISH_OFF = "Auto-publish is off for this connection.";
export const RELEASE_IN_PROGRESS = "Another build is being released.";

/** Publishes one version: the owner's, or the owner's agent's under the auto-publish switch. */
export function createPublisher({
  transact,
  logger,
  image,
  releaseCapability,
  packages,
  clock,
}: {
  transact: Transact;
  logger: Logger;
  image: LiveImage;
  releaseCapability?: ReleaseCapability;
  packages: ModulePackageCatalog;
  clock: () => Date;
}) {
  return async (
    owner: { userId: string },
    input: VersionPublishInput,
    agentConnectionId: string | null,
  ) => {
    const byAgent = agentConnectionId !== null;
    if (!z.uuid().safeParse(input.sandboxId).success) {
      throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
    }
    const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
    const releaseTransact = releaseCapability ? releaseCapability.transact : transact;
    const result = await releaseTransact((tx) =>
      requestPublish(tx, { owner, input, agentConnectionId, preflight, image, packages, clock }),
    ).catch((error: unknown) => {
      const code = refusalCodeOf(error);
      if (code) logger.warn({ ...input, code, byAgent }, "Version publish refused");
      if (isUniqueViolation(error, ONE_RELEASE_IN_PROGRESS)) throw conflict(RELEASE_IN_PROGRESS);
      throw error;
    });
    const { attempt } = result;
    if (!result.created) {
      logger.info(
        { buildId: attempt.id, sandboxId: input.sandboxId },
        "Version publish already pending",
      );
      return result;
    }
    const { sandboxId, runId } = input;
    logger.info(
      { buildId: attempt.id, releaseId: attempt.releaseId, sandboxId, runId, byAgent },
      "Version publish requested",
    );
    return result;
  };
}
