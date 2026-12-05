import { createHash } from "node:crypto";
import { ApplicationError } from "@broccoli/sdk";

import type { SandboxBuild, SandboxSlot } from "./sandboxValues";

/** Browsers reach the agent slot on live's host at this port, which live publishes. */
export const AGENT_SLOT_PORT = 8082;
/** Browsers reach the people slot on live's host at this port, which live publishes. */
export const PEOPLE_SLOT_PORT = 8081;

/** The address of each slot the admin set, by origin; an unset slot uses live's host. */
export type SandboxUrls = Partial<Record<SandboxSlot, string>>;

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

/** The slot's address as set: the admin's, else live's host on the slot's port; for display. */
export function slotAddress(
  slot: SandboxSlot,
  { liveOrigin, overrides }: { liveOrigin: string; overrides: SandboxUrls },
): string {
  return overrides[slot] ?? slotOrigin(liveOrigin, slot);
}

/**
 * The slot's address a sign-in link may go to: never live's origin or the other slot's, which would
 * hand the ticket to another server, and never http under an https live.
 */
export function slotUrl(
  slot: SandboxSlot,
  addresses: { liveOrigin: string; overrides: SandboxUrls },
): string {
  const url = new URL(slotAddress(slot, addresses));
  const live = new URL(addresses.liveOrigin);
  const other = slot === "AGENT" ? "PEOPLE" : "AGENT";
  if (url.origin === live.origin) {
    throw unavailable(`The ${SLOT_NAMES[slot]} slot can't use live's address.`);
  }
  if (url.origin === new URL(slotAddress(other, addresses)).origin) {
    throw unavailable(
      `The ${SLOT_NAMES[slot]} slot can't use the ${SLOT_NAMES[other]} slot's address.`,
    );
  }
  if (live.protocol === "https:" && url.protocol !== "https:") {
    throw unavailable(`The ${SLOT_NAMES[slot]} slot needs an https address, as live has.`);
  }
  return url.origin;
}

/** "sha256:" and the hex SHA-256 of the build's canonical JSON, keys sorted. */
export function buildDigest(build: SandboxBuild): string {
  return `sha256:${createHash("sha256").update(canonicalJson(build)).digest("hex")}`;
}

/** Each slot's browser port on live's host. */
export const SLOT_PORTS = { AGENT: AGENT_SLOT_PORT, PEOPLE: PEOPLE_SLOT_PORT } as const;

/** How messages name each slot. */
export const SLOT_NAMES = { AGENT: "agent", PEOPLE: "people" } as const;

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

function unavailable(message: string): ApplicationError {
  return new ApplicationError("UNAVAILABLE", message);
}
