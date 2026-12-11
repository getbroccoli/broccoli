import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { AGENT_WRITE_SCOPE, PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";

import { type AgentConnectionService, createAgentConnectionService } from "../../agentAccess";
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

export type AgentConnectionOfCall = { id: string; clientId: string };

interface PublishRequest {
  owner: { userId: string };
  input: VersionPublishInput;
  /** The agent connection auto-publishing, or null for the owner's own publish. */
  agentConnection: AgentConnectionOfCall | null;
  connections: Pick<AgentConnectionService, "holdConnection">;
  preflight: Awaited<ReturnType<typeof readReleasePreflight>>;
  image: LiveImage;
  packages: ModulePackageCatalog;
  clock: () => Date;
}

/** One release transaction: records the attempt for the previewed run, or returns the pending one. */
export async function requestPublish(
  tx: Tx,
  { owner, input, agentConnection, connections, preflight, image, packages, clock }: PublishRequest,
) {
  const byAgent = agentConnection !== null;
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
    agentConnection === null ? null : { owner, agentConnection, connections },
  );
  const { module, version } = await requirePublishable(tx, {
    sandbox,
    packages,
    image,
    run,
    hasPending: pending !== null,
  });
  const now = clock();
  const attempt = await releases.insertPublishAttempt(
    publishAttemptOf({ owner, sandbox, run, module, version, byAgent, now }),
  );
  tx.publish("sandboxes.version_publish_requested", {
    buildId: attempt.id,
    sandboxId: sandbox.id,
    sandboxName: sandbox.name,
    approvedBy: owner.userId,
    module,
    version,
    byAgent,
  });
  return { attempt, created: true };
}

function publishAttemptOf({
  owner,
  sandbox,
  run,
  module,
  version,
  byAgent,
  now,
}: {
  owner: { userId: string };
  sandbox: Awaited<ReturnType<typeof lockedPreviewRun>>["sandbox"];
  run: Awaited<ReturnType<typeof lockedPreviewRun>>["run"];
  module: string;
  version: string;
  byAgent: boolean;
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
    requestedByAgent: byAgent,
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
    sandbox: Awaited<ReturnType<typeof lockedPreviewRun>>["sandbox"];
    packages: ModulePackageCatalog;
    image: LiveImage;
    run: Awaited<ReturnType<typeof lockedPreviewRun>>["run"];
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

/** Under the release lock the run is the one asked for and, for an auto-publish, the switch is still on for its connection. */
async function lockedPreviewRun(
  tx: Tx,
  input: VersionPublishInput,
  auto: {
    owner: { userId: string };
    agentConnection: AgentConnectionOfCall;
    connections: Pick<AgentConnectionService, "holdConnection">;
  } | null,
) {
  if (auto) {
    const { owner, agentConnection, connections } = auto;
    if ((await autoPublishRepository(tx).lockConnectionId(owner.userId)) !== agentConnection.id) {
      throw conflict(AUTO_PUBLISH_OFF);
    }
    // After the release lock, so a disconnect that commits first stops the publish.
    const held = await connections.holdConnection(PrincipalSecurityContext.system(), tx, {
      userId: owner.userId,
      clientId: agentConnection.clientId,
      connectionId: agentConnection.id,
    });
    if (!held?.scopes.includes(AGENT_WRITE_SCOPE)) throw conflict(AUTO_PUBLISH_OFF);
  }
  const sandboxes = sandboxRepository(tx);
  const sandbox = await sandboxes.lock(input.sandboxId);
  if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
  const run = await sandboxes.findLiveRun(sandbox.id);
  if (!run || run.id !== input.runId || run.buildDigest !== input.buildDigest) {
    throw new PreviewChangedError();
  }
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
const AUTO_PUBLISH_OFF = "Auto-publish is off for this connection.";
export const RELEASE_IN_PROGRESS = "Another build is being released.";

/** Publishes one version: the owner's, or the owner's agent's under the auto-publish switch. */
export function createPublisher({
  orm,
  transact,
  logger,
  image,
  releaseCapability,
  packages,
  clock,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  image: LiveImage;
  releaseCapability?: ReleaseCapability;
  packages: ModulePackageCatalog;
  clock: () => Date;
}) {
  const connections = createAgentConnectionService({ orm, transact, logger });
  return async (
    owner: { userId: string },
    input: VersionPublishInput,
    agentConnection: AgentConnectionOfCall | null,
  ) => {
    const byAgent = agentConnection !== null;
    if (!z.uuid().safeParse(input.sandboxId).success) {
      throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
    }
    const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
    const releaseTransact = releaseCapability ? releaseCapability.transact : transact;
    const result = await releaseTransact((tx) =>
      requestPublish(tx, {
        owner,
        input,
        agentConnection,
        connections,
        preflight,
        image,
        packages,
        clock,
      }),
    ).catch((error: unknown) => {
      throw loggedRefusal(logger, { ...input, byAgent }, error);
    });
    logPublish(logger, input, result, byAgent);
    return result;
  };
}

/** The error to throw: a lost release-lock race is a conflict; refusals are logged. */
function loggedRefusal(
  logger: Logger,
  fields: VersionPublishInput & { byAgent: boolean },
  error: unknown,
) {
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
  byAgent: boolean,
) {
  if (!created) {
    logger.info({ buildId: attempt.id, sandboxId }, "Version publish already pending");
    return;
  }
  logger.info(
    { buildId: attempt.id, releaseId: attempt.releaseId, sandboxId, runId, byAgent },
    "Version publish requested",
  );
}
