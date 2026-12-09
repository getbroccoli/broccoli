// Public values.
export { isPeopleSlot, SANDBOX_SLOTS, SELF_HOSTED_SANDBOX_SLOTS, SLOT_PORTS } from "./sandboxSlots";
export {
  PUBLIC_SUFFIX_SITES,
  readRunUrl,
  runHostOrigin,
  runSiteAllowed,
  runUrlsOverlap,
} from "./slotSites";

// Public types.
export type { SandboxSlot } from "./sandboxSlots";
export type { RunSites, SitePolicy } from "./slotSites";
