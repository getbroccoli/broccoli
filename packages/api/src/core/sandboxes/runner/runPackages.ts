import { createHash } from "node:crypto";
import type { Logger } from "@getbroccoli/sdk";

import type { ClaimedRun } from "../app";
import type { ControlTransport } from "../http";

/** A package of the run's build, fetched from live and checked against its digest. */
export interface RunPackage {
  moduleId: string;
  version: string;
  digest: string;
  bytes: Buffer;
}

/**
 * True for a build with packages whose claim lacks an approved host of its own; live's claim judged
 * the host, and the runner refuses such a run before it asks for anything.
 */
export function lacksOwnSite(run: ClaimedRun): boolean {
  return run.packages.length > 0 && !(run.ownSite && run.origin !== null);
}

/**
 * Fetches each package of the claimed run over the control channel; throws when live refuses one
 * or its bytes don't match its digest, so the child never starts on them.
 */
export async function fetchRunPackages(
  control: Pick<ControlTransport, "fetchBytes">,
  run: ClaimedRun,
  logger: Logger,
  signal?: AbortSignal,
): Promise<RunPackage[]> {
  const fetched: RunPackage[] = [];
  for (const entry of run.packages) {
    signal?.throwIfAborted();
    const { status, bytes } = await control.fetchBytes({
      path: `/v1/run/packages/${entry.digest}`,
      credential: run.credential,
      signal,
    });
    signal?.throwIfAborted();
    if (status !== 200) throw new Error(`Live refused the package fetch with ${status}`);
    if (digestOf(bytes) !== entry.digest) {
      logger.warn(
        { runId: run.id, digest: entry.digest },
        "Sandbox package doesn't match its digest",
      );
      throw new Error("A fetched package doesn't match its digest");
    }
    fetched.push({ ...entry, bytes });
  }
  return fetched;
}

function digestOf(bytes: Buffer): string {
  return "sha256:" + createHash("sha256").update(bytes).digest("hex");
}
