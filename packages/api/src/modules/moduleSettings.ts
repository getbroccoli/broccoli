import type { Deployment } from "../core/env";
import type { CatalogueModule } from "../core/moduleOff";
import type { ReleaseCapability, SandboxReadoutService, SandboxService } from "../core/sandboxes";
import type { OptionalModule } from "./optionalModule";
import type { SlackUrls } from "./slack";

/** Settings that only some modules need, given by the server's `main.ts`. */
export interface ModuleSettings {
  deployment: Deployment;
  brandLookupUrl: string | null;
  /** Null in a sandbox, which reaches no integration. */
  slack: SlackUrls | null;
  /** OpenRouter's API, and `OPENROUTER_API_KEY` or null. */
  openRouter: { url: string; key: string | null };
  /** Null in a sandbox, which makes no AI decisions. */
  broccoliAiUrl: string | null;
  /** Resend's API, for an owner who chose to send email with their Resend key. */
  resendApiUrl: string;
  /** Google's Routes API, for driving distances with an admin's own key. */
  googleRoutesUrl: string;
  /** The European Central Bank's 90-day rate history. Null in a sandbox, which reaches no integration. */
  ecbHistoryUrl: string | null;
  /** The modules this build runs, of those it may leave out. */
  modules: readonly OptionalModule[];
  /** Every optional module this instance could run, those left out too; `modules` when absent. */
  catalogue?: readonly CatalogueModule[];
  /** Live's sandboxes, where it serves a slot: Settings needs them, agent tools and upload the agent slot. */
  sandboxes?: SandboxService;
  sandboxReadouts?: SandboxReadoutService;
  /** Live's release, which Settings shows where live serves no slot. */
  release: string;
  releaseIdentity?: string;
  releaseCapability?: ReleaseCapability;
}
