import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { createInstanceService } from "../instance";
import {
  configuredSlotUrl,
  fixedOriginOwnSite,
  PUBLIC_SUFFIX_SITES,
  type SandboxSlot,
  type SlotSite,
  type SlotSites,
} from "./domain";

const instances = createInstanceService();

/** Reads live's assigned origin once it is committed; undefined where no slot has a fixed origin. */
export function createManagedOriginReader(
  sites: SlotSites,
): ((core: ModuleDependencies) => Promise<string | null>) | undefined {
  if (!Object.values(sites).some((site) => site && "fixedOrigin" in site)) return undefined;
  const origins = new WeakMap<ModuleDependencies, string>();
  return async (core) => {
    const saved = origins.get(core);
    if (saved) return saved;
    const assigned = (await instances.readInstance(core.orm)).assignment?.publicOrigin;
    // Managed init can repeat but cannot change a committed assignment.
    if (assigned) origins.set(core, assigned);
    return assigned ?? null;
  };
}

/** How a slot's runs get their origin: per-run hosts on self-hosted, a fixed origin on managed. */
export function controlSiteOf(
  slot: SandboxSlot,
  site: SlotSite | undefined,
  live: { publicUrl?: string; managedOrigin?: () => Promise<string | null>; slotSites: SlotSites },
) {
  if (!site) return {};
  if ("runUrl" in site)
    return {
      runHosts: {
        runUrl: site.runUrl,
        liveUrl: live.publicUrl!,
        sites: PUBLIC_SUFFIX_SITES,
        sharedSite: site.sharedSite === true,
      },
    };
  return {
    fixedOrigin: async () => {
      const liveOrigin = await live.managedOrigin?.();
      if (!liveOrigin) return null;
      const origin = configuredSlotUrl(slot, liveOrigin, live.slotSites);
      return { origin, ownSite: fixedOriginOwnSite(origin, liveOrigin) };
    },
  };
}
