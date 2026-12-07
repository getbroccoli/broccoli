import { createHash } from "node:crypto";

import { runHostOrigin, type SandboxSlot, SLOT_PORTS } from "../../sandboxSites";
import type { SandboxBuild } from "./sandboxValues";

/** How messages name each slot. */
export const SLOT_NAMES = { AGENT: "agent", PEOPLE: "people" } as const;

const SANDBOX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The sandbox's database and role name; only a lowercase uuid can name one, so no input reaches SQL. */
export function sandboxDatabaseName(sandboxId: string): string {
  if (!SANDBOX_ID.test(sandboxId)) {
    throw new Error("Not a sandbox id");
  }
  return `sbx_${sandboxId.replaceAll("-", "")}`;
}

/** The slot's origin: live's scheme and host on the slot's port. */
export function slotOrigin(liveOrigin: string, slot: SandboxSlot): string {
  const url = new URL(liveOrigin);
  url.port = String(SLOT_PORTS[slot]);
  return url.origin;
}

/**
 * Where browsers open a run: its own host under the slot's run URL when one is set, else the slot
 * port on live's host. Configuration and the run id decide it, never a request.
 */
export function runOrigin(
  run: { id: string; slot: SandboxSlot },
  liveOrigin: string,
  runUrl: string | undefined,
): string {
  return runUrl === undefined ? slotOrigin(liveOrigin, run.slot) : runHostOrigin(runUrl, run.id);
}

/** SHA-256 of the ordered digests and packaged identity, or the legacy release label. */
export function buildDigest({ packages, release, releaseIdentity }: SandboxBuild): string {
  const canonical =
    releaseIdentity === undefined ? { packages, release } : { packages, releaseIdentity };
  return `sha256:${createHash("sha256").update(JSON.stringify(canonical)).digest("hex")}`;
}
