import { createHash } from "node:crypto";
import { ApplicationError } from "@getbroccoli/sdk";

import {
  PUBLIC_SUFFIX_SITES,
  runHostOrigin,
  runSiteAllowed,
  type SandboxSlot,
  SLOT_PORTS,
} from "../../sandboxSites";
import type { SandboxBuild } from "./sandboxValues";

/** The names used in slot commands and paths. */
export const SLOT_NAMES = {
  AGENT: "agent",
  PEOPLE: "people",
  SECOND_PEOPLE: "second-people",
} as const;

export function slotLabel(slot: SandboxSlot): string {
  return SLOT_NAMES[slot].replace("-", " ");
}

/** Configuration for a slot's per-run hosts or its fixed HTTPS origin. */
export type SlotSite = { runUrl: string; sharedSite?: boolean } | { fixedOrigin: string };
export type SlotSites = Partial<Record<SandboxSlot, SlotSite>>;

/** Whether the slot's runs share one site under its run URL's registrable domain. */
export function runsShareOneSite(site: SlotSite | undefined): boolean {
  return site !== undefined && "runUrl" in site && site.sharedSite === true;
}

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
 * Where browsers open a run, from the slot configuration and the run id.
 */
export function runOrigin(
  run: { id: string; slot: SandboxSlot },
  liveOrigin: string,
  sites: SlotSites,
): string {
  const site = sites[run.slot];
  return site && "runUrl" in site
    ? runHostOrigin(site.runUrl, run.id)
    : configuredSlotUrl(run.slot, liveOrigin, sites);
}

/** The slot's configured URL, with fixed origins checked against live and the other slots. */
export function configuredSlotUrl(slot: SandboxSlot, liveOrigin: string, sites: SlotSites): string {
  const site = sites[slot];
  if (!site) return slotOrigin(liveOrigin, slot);
  if ("runUrl" in site) return site.runUrl;
  const { fixedOrigin } = site;
  if (
    fixedOrigin === new URL(liveOrigin).origin ||
    Object.entries(sites).some(
      ([other, configured]) =>
        other !== slot &&
        configured &&
        "fixedOrigin" in configured &&
        configured.fixedOrigin === fixedOrigin,
    )
  ) {
    throw new ApplicationError("UNAVAILABLE", "This sandbox slot needs a distinct origin.");
  }
  return fixedOrigin;
}

/**
 * Whether a fixed slot origin lies on a site apart from live's, so live's cookies and storage stay
 * out of its runs' reach.
 */
export function fixedOriginOwnSite(origin: string, liveOrigin: string): boolean {
  return runSiteAllowed(origin, {
    liveUrl: liveOrigin,
    sites: PUBLIC_SUFFIX_SITES,
    sharedSite: true,
  });
}

/** SHA-256 of the ordered digests and packaged identity, or the legacy release label. */
export function buildDigest({ packages, release, releaseIdentity }: SandboxBuild): string {
  const canonical =
    releaseIdentity === undefined ? { packages, release } : { packages, releaseIdentity };
  return `sha256:${createHash("sha256").update(JSON.stringify(canonical)).digest("hex")}`;
}
