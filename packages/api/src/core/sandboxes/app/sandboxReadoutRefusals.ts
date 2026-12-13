import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { sandboxRepository, type StoredSandboxRun } from "../db";

/** Why a readout refused a run the caller may read. */
export const SANDBOX_READOUT_REFUSALS = [
  "RUN_ENDED",
  "RUN_NOT_READY",
  "RUN_NOT_SERVED",
  "SLOT_UNREACHABLE",
] as const;
export type SandboxReadoutRefusal = (typeof SANDBOX_READOUT_REFUSALS)[number];

/** A readout refused for a reason the caller can act on, such as waiting for the run. */
export class SandboxReadoutRefused extends ApplicationError {
  readonly reason: SandboxReadoutRefusal;

  constructor(reason: SandboxReadoutRefusal) {
    const [code, message] = REFUSALS[reason];
    super(code, message);
    this.name = "SandboxReadoutRefused";
    this.reason = reason;
  }
}

/** A run known to the caller but no longer ready has a specific readout refusal. */
export function requireReadyReadoutRun(run: StoredSandboxRun): void {
  if (run.endedAt) throw new SandboxReadoutRefused("RUN_ENDED");
  if (run.state !== "READY") throw new SandboxReadoutRefused("RUN_NOT_READY");
}

/** Recheck the exact run after an awaited read or exchange. */
export async function checkReadoutRun(
  orm: Orm,
  runId: string,
  checkDeadline?: () => void,
): Promise<void> {
  checkDeadline?.();
  const now = await sandboxRepository(orm).findRun(runId);
  checkDeadline?.();
  if (!now || now.endedAt || now.state !== "READY") throw new SandboxReadoutRefused("RUN_ENDED");
}

/**
 * An ended run keeps its page only while it is its slot's latest: a newer start, even one still
 * preparing, takes the place, and a run it ties with cannot be told apart from it.
 */
export async function requireLatestEndedRun(orm: Orm, run: StoredSandboxRun): Promise<void> {
  const latest = await sandboxRepository(orm).findLatestSlotRun(run.slot);
  if (!latest || latest.id !== run.id) throw new SandboxReadoutRefused("RUN_ENDED");
}

/** Why a readout refused a run it could not read a page for. */
export function refusalOf(reply: { status: number } | null): SandboxReadoutRefusal {
  return reply?.status === 404 ? "RUN_NOT_SERVED" : "SLOT_UNREACHABLE";
}

const REFUSALS: Record<SandboxReadoutRefusal, [ApplicationError["code"], string]> = {
  RUN_ENDED: ["CONFLICT", "This sandbox run has ended."],
  RUN_NOT_READY: ["CONFLICT", "This sandbox run isn't ready yet."],
  RUN_NOT_SERVED: ["CONFLICT", "The sandbox slot isn't serving this run."],
  SLOT_UNREACHABLE: ["UNAVAILABLE", "The sandbox slot can't serve this read; try again shortly."],
};
