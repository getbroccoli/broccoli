import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";

import {
  type ModuleBuild,
  moduleBuildsRepository,
  ONE_RELEASE_IN_PROGRESS,
  type SandboxRepository,
  sandboxRepository,
  type StoredSandbox,
  type StoredSandboxRun,
} from "../db";
import {
  changedModules,
  PreviewChangedError,
  RELEASE_IDENTITY,
  requireSandboxAction,
  requireVersionPublisher,
  SANDBOX_NOT_FOUND,
  type SandboxBuild,
} from "../domain";
import type { ModulePackageCatalog } from "../ports";
import { buildApprovalRefusal } from "./buildApprovalRefusal";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import { readReleasePreflight, type ReleaseCapability } from "./buildReleasePreflight";
import type { VersionPublishInput } from "./buildApprovals";

interface PublishRequest {
  ctx: SecurityContext;
  owner: { userId: string };
  input: VersionPublishInput;
  preflight: Awaited<ReturnType<typeof readReleasePreflight>>;
  image: LiveImage;
  packages: ModulePackageCatalog;
  clock: () => Date;
}

/** One release transaction: records the attempt for the previewed run, or returns the pending one. */
export async function requestPublish(
  tx: Tx,
  { ctx, owner, input, preflight, image, packages, clock }: PublishRequest,
) {
  const releases = moduleBuildsRepository(tx);
  await releases.lockReleases();
  const sandboxes = sandboxRepository(tx);
  const pending = await releases.pendingPublishAttempt();
  if (pending && (await isPendingRetry(sandboxes, ctx, pending, input))) {
    return { attempt: pending, created: false };
  }
  if ("error" in preflight) throw preflight.error;
  if (preflight.refusal !== null) throw new ApplicationError("UNAVAILABLE", preflight.refusal);
  const sandbox = await lockedPublishableSandbox(sandboxes, ctx, input.sandboxId);
  const run = await requirePreviewedRun(sandboxes, input);
  const { module, version } = await requirePublishable(tx, {
    sandbox,
    packages,
    image,
    run,
    hasPending: pending !== null,
  });
  const now = clock();
  const attempt = await releases.insertPublishAttempt(
    publishAttemptOf({ owner, sandbox, run, module, version, now }),
  );
  tx.publish("sandboxes.version_publish_requested", {
    buildId: attempt.id,
    sandboxId: sandbox.id,
    version,
  });
  return { attempt, created: true };
}

function publishAttemptOf({
  owner,
  sandbox,
  run,
  module,
  version,
  now,
}: {
  owner: { userId: string };
  sandbox: StoredSandbox;
  run: StoredSandboxRun;
  module: string;
  version: string;
  now: Date;
}) {
  return {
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
    // The agent's note belongs to the digest it marked ready.
    note: sandbox.readyDigest === run.buildDigest ? sandbox.readyNote : null,
    releaseId: randomUUID(),
    releaseRequestedBy: owner.userId,
    releaseRequestedAt: now,
  };
}

/** The one change the run makes against live, refused while the run, live or a release blocks it. */
async function requirePublishable(
  tx: Tx,
  {
    sandbox,
    packages,
    image,
    run,
    hasPending,
  }: {
    sandbox: StoredSandbox;
    packages: ModulePackageCatalog;
    image: LiveImage;
    run: StoredSandboxRun;
    hasPending: boolean;
  },
) {
  const live = await effectiveLiveBuildOf(tx, image);
  const refusal = await buildApprovalRefusal(tx, packages, run, live);
  if (refusal) throw conflict(refusal);
  // The owner publishes the version the agent marked ready, and nothing else.
  if (sandbox.readyDigest !== run.buildDigest) throw new PreviewChangedError();
  if (hasPending || (await moduleBuildsRepository(tx).pendingRevert())) {
    throw conflict(RELEASE_IN_PROGRESS);
  }
  const change = onlyChange(await changedVersions(tx, packages, run.build, live.build));
  if (!change) throw conflict(NOT_ONE_MODULE);
  return change;
}

/** Under the release lock, the preview the caller may publish. */
async function lockedPublishableSandbox(
  sandboxes: SandboxRepository,
  ctx: SecurityContext,
  sandboxId: string,
) {
  const sandbox = await sandboxes.lock(sandboxId);
  if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
  requireSandboxAction(ctx, sandbox, "PUBLISH");
  return sandbox;
}

/** A repeat of the pending publish: the same build of the same run in a preview the caller may publish. */
async function isPendingRetry(
  sandboxes: SandboxRepository,
  ctx: SecurityContext,
  pending: ModuleBuild,
  input: VersionPublishInput,
) {
  if (pending.testedInRun !== input.runId || pending.buildDigest !== input.buildDigest) {
    return false;
  }
  const run = await sandboxes.findRun(pending.testedInRun);
  if (run?.sandboxId !== input.sandboxId) return false;
  await lockedPublishableSandbox(sandboxes, ctx, input.sandboxId);
  return true;
}

/** The preview still runs the run and build asked for. */
async function requirePreviewedRun(sandboxes: SandboxRepository, input: VersionPublishInput) {
  const run = await sandboxes.findLiveRun(input.sandboxId);
  if (!run || run.id !== input.runId || run.buildDigest !== input.buildDigest) {
    throw new PreviewChangedError();
  }
  return run;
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
    // null for a module the build lacks: live gained it after the build was made.
    version:
      rows.find((row) => build.packages.includes(row.digest) && row.module === module)?.version ??
      null,
  }));
}

/** The one module and version a list of changes holds, or null: none, several or a module the build lacks. */
export function onlyChange(changed: Awaited<ReturnType<typeof changedVersions>>) {
  const [only] = changed;
  return changed.length === 1 && only!.version !== null
    ? { module: only!.module, version: only!.version }
    : null;
}

export function refusalCodeOf(error: unknown) {
  if (error instanceof PreviewChangedError) return error.code;
  return error instanceof ApplicationError &&
    (error.code === "CONFLICT" || error.code === "UNAVAILABLE")
    ? error.code
    : null;
}

const NOT_ONE_MODULE = "This preview doesn’t change exactly one module.";
export const RELEASE_IN_PROGRESS =
  "Another publish or undo is under way. Try again when it’s done.";

/** Publishes the version the owner tried, or that the owner's publishing agent marked ready in its preview. */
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
  return async (ctx: SecurityContext, asked: VersionPublishInput) => {
    const owner = requireVersionPublisher(ctx, "Only the owner can publish a version.");
    if (!z.uuid().safeParse(asked.sandboxId).success) {
      throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
    }
    // Stored ids are lowercase; PostgreSQL takes a uuid in any case, but the checks compare strings.
    const input = {
      ...asked,
      sandboxId: asked.sandboxId.toLowerCase(),
      runId: asked.runId.toLowerCase(),
    };
    // Refused before the logged checks, so the log never carries text that isn't a digest.
    if (!RELEASE_IDENTITY.test(input.buildDigest)) throw new PreviewChangedError();
    const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
    const releaseTransact = releaseCapability ? releaseCapability.transact : transact;
    const result = await releaseTransact((tx) =>
      requestPublish(tx, { ctx, owner, input, preflight, image, packages, clock }),
    ).catch((error: unknown) => {
      throw loggedRefusal(logger, input, error);
    });
    logPublish(logger, input, result);
    return result;
  };
}

/** The error to throw: a lost release-lock race is a conflict; refusals are logged. */
function loggedRefusal(logger: Logger, fields: VersionPublishInput, error: unknown) {
  const refusal = isUniqueViolation(error, ONE_RELEASE_IN_PROGRESS)
    ? conflict(RELEASE_IN_PROGRESS)
    : error;
  const code = refusalCodeOf(refusal);
  if (code) logger.warn({ ...fields, code }, "Version publish refused");
  return refusal;
}

function logPublish(
  logger: Logger,
  { sandboxId, runId }: VersionPublishInput,
  { attempt, created }: { attempt: { id: string; releaseId: string | null }; created: boolean },
) {
  if (!created) {
    logger.info({ buildId: attempt.id, sandboxId }, "Version publish already pending");
    return;
  }
  logger.info(
    { buildId: attempt.id, releaseId: attempt.releaseId, sandboxId, runId },
    "Version publish requested",
  );
}
