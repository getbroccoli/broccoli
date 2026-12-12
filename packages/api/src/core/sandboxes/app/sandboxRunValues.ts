import { randomUUID } from "node:crypto";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { StoredSandbox, StoredSandboxRun } from "../db";
import { buildDigest } from "../domain";
import type { SelectedBuild } from "./sandboxBuilds";
import { randomSecret, sealSandboxSecrets } from "./sandboxSecrets";

/** Who starts a run: the caller's user, and their agent connection when an agent calls. */
export interface RunStarter {
  startedBy: string;
  viaAgentConnection: string | null;
}

export function starterOf(ctx: SecurityContext, sandbox: StoredSandbox): RunStarter {
  return {
    startedBy: ctx.user?.userId ?? sandbox.createdBy,
    viaAgentConnection: ctx.agentConnection?.id ?? null,
  };
}

/** A new run of the sandbox with `build`, waiting for prepare. */
export function newRun(
  sandbox: StoredSandbox,
  { build, baseline }: SelectedBuild,
  { startedBy, viaAgentConnection }: RunStarter,
  now: Date,
): StoredSandboxRun {
  return {
    id: randomUUID(),
    sandboxId: sandbox.id,
    slot: sandbox.slot,
    startedBy,
    viaAgentConnection,
    build,
    buildDigest: buildDigest(build),
    ...baseline,
    attestedReleaseIdentity: null,
    migrationWitness: null,
    state: "PREPARING",
    startingDatabase: "FRESH_DATABASE",
    credentialHash: null,
    migrations: null,
    startedAt: now,
    endedAt: null,
    endReason: null,
  };
}

/** A new sandbox with fresh secrets, waiting for its first run. */
export function newSandbox(
  start: Pick<StoredSandbox, "name" | "slot" | "startingData" | "createdBy" | "build">,
  { secretBox, clock }: { secretBox: SecretBox; clock: () => Date },
): StoredSandbox {
  const secrets = { databasePassword: randomSecret(), sandboxKey: randomSecret() };
  return {
    ...start,
    id: randomUUID(),
    buildDigest: buildDigest(start.build),
    readyDigest: null,
    readyNote: null,
    readyAt: null,
    secrets: sealSandboxSecrets(secretBox, secrets),
    preparedAt: null,
    lastUsedAt: clock(),
  };
}
