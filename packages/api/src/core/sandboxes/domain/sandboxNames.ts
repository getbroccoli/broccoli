import { createHash } from "node:crypto";

import { runHostOrigin, type SandboxSlot } from "../../sandboxSites";
import type { SandboxBuild } from "./sandboxValues";

/** Browsers reach the agent slot on live's host at this port, which live publishes. */
export const AGENT_SLOT_PORT = 8082;
/** Browsers reach the people slot on live's host at this port, which live publishes. */
export const PEOPLE_SLOT_PORT = 8081;

/** Each slot's browser port on live's host. */
export const SLOT_PORTS = { AGENT: AGENT_SLOT_PORT, PEOPLE: PEOPLE_SLOT_PORT } as const;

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

/** "sha256:" and the hex SHA-256 of the build's canonical JSON, keys sorted. */
export function buildDigest(build: SandboxBuild): string {
  return `sha256:${createHash("sha256").update(canonicalJson(build)).digest("hex")}`;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
