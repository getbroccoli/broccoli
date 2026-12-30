import { isIP } from "node:net";
import { z } from "zod";

import { parseOrigin } from "../utils";
import * as managedBackups from "./managedBackupEnv";
import {
  checkManagedSandboxes,
  managedSandboxEnv,
  managedSandboxVariables,
  type ManagedSandboxEnv,
} from "./managedSandboxEnv";
import {
  PUBLIC_SUFFIX_SITES,
  readRunUrl,
  SANDBOX_SLOTS,
  type SandboxSlot,
  SLOT_PORTS,
} from "./sandboxSites";

export type { ManagedSandboxEnv } from "./managedSandboxEnv";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

const MODES = ["self_hosted", "managed", "sandbox"] as const;

/**
 * Self-hosted installs create their owner on first visit; managed ones through the sign-in service;
 * a sandbox runs a build on its own database for a live instance, which signs people in by link.
 */
export type Mode = (typeof MODES)[number];

/** How this installation runs; each mode carries only its own settings. */
export type Deployment = SelfHostedDeployment | ManagedDeployment | SandboxDeployment;

export interface SelfHostedDeployment {
  mode: "self_hosted";
  /** Selects supervised releases on supported self-hosted installations. */
  supervisedReleases?: true;
  /** The address browsers use; unset means it is taken from each request. */
  publicUrl?: string;
  /** The proxies whose forwarded address and protocol Broccoli trusts, such as `loopback`. */
  trustedProxy?: string;
  /** The agent slot's socket folder Compose shares with its runner; unset serves no slot. */
  agentSlotFolder?: string;
  /**
   * `https://*.<parent>[:port]`: each agent-slot run gets the host `<run id>.<parent>`, a site of
   * its own, which candidate packages need. Unset opens runs on the slot port.
   */
  agentSandboxRunUrl?: string;
  /**
   * Agent-slot runs share one site under a registrable domain that serves nothing else, rather than
   * each its own under a private public suffix.
   */
  agentSandboxSharedSite?: true;
}

/** The public accounts service; dev and tests point `MANAGED_ACCOUNTS_URL` elsewhere. */
export const DEFAULT_ACCOUNTS_URL = "https://accounts.getbroccoli.com";

/** Boot settings of a managed instance: the trust anchor for its signed init. */
export interface ManagedDeployment extends managedBackups.ManagedBackupsDeployment {
  mode: "managed";
  /** The pool slot; init tokens are addressed to `instance:<instanceId>`. */
  instanceId: string;
  /** Issuer of init tokens and sign-in tickets; its keys are at `/.well-known/jwks.json`. */
  accountsOrigin: string;
  /** Broccoli's mail relay, which sends the instance's email unless its owner chose a provider. */
  mailRelayUrl: string;
  /** Broccoli's relay to Google Maps, for driving distances; unset makes no lookup. */
  distanceRelayUrl?: string;
  sandboxes?: ManagedSandboxEnv;
  sandboxSlotRequests?: true;
}

/** A sandbox started by its live instance's runner, which fixes every value. */
export interface SandboxDeployment {
  mode: "sandbox";
  sandboxId: string;
  runId: string;
  /** The bearer token of the child's loopback mail readout, which only its runner holds; it grants nothing else. */
  readoutToken: string;
  name: string;
  /** The release this sandbox runs, shown on its banner. */
  release: string;
  slot: SandboxSlot;
  /** The run's own HTTPS origin; unset takes it from each request on the slot port. */
  publicUrl?: string;
  /** Only checks the selected packages' definitions, then exits, before preparation ends. */
  checkPackages?: true;
}

export interface Env {
  databaseUrl: string;
  port: number;
  logLevel: LogLevel;
  /** Folder of the built web app to serve; unset serves only the API. */
  webDir?: string;
  /** The release this Broccoli reports, such as `0.1.42+abc1234`; unset reads the server's version. */
  version?: string;
  deployment: Deployment;
  /** A self-hosted install's OpenRouter key for AI decisions; null uses Broccoli AI. */
  openRouterKey: string | null;
  /**
   * Broccoli AI: a self-hosted install without its own key asks it with a free token, and a
   * managed instance with the credential its init carries.
   */
  broccoliAiUrl: string | null;
  /** Folder for files that must survive restarts, such as `secrets/`. */
  dataDir: string;
  /** Favicon service that finds the logo of an email domain; null makes no lookup. */
  brandLookupUrl: string | null;
  /** The Slack OAuth relay on the integrations service; null in a sandbox, which reaches no integration. */
  slackRelayUrl: string | null;
}

// shortcut: the production integrations service is not live yet; switch to https://integrations.getbroccoli.com before the release.
const DEFAULT_SLACK_RELAY_URL = "https://integrations.dev.getbroccoli.com";

// shortcut: the production integrations service is not live yet; switch to https://integrations.getbroccoli.com/ai before the release.
const DEFAULT_BROCCOLI_AI_URL = "https://integrations.dev.getbroccoli.com/ai";

// shortcut: the production integrations service is not live yet; switch to https://integrations.getbroccoli.com/mail before the release.
const DEFAULT_MAIL_RELAY_URL = "https://integrations.dev.getbroccoli.com/mail";

/** Compose passes unset variables as empty strings, so blank means unset. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

/** Express proxy names, addresses and CIDRs, so a bare number or typo is refused here. */
function isTrustedProxy(value: string): boolean {
  const presets = new Set(["loopback", "linklocal", "uniquelocal"]);
  return value.split(",").every((part) => {
    const token = part.trim();
    if (presets.has(token)) return true;
    const [address, prefix] = token.split("/");
    const family = address === undefined ? 0 : isIP(address);
    if (family === 0) return false;
    if (prefix === undefined) return true;
    return /^\d{1,3}$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128);
  });
}

const SANDBOX_VARIABLES = [
  "SANDBOX_ID",
  "SANDBOX_RUN_ID",
  "SANDBOX_READOUT_TOKEN",
  "SANDBOX_NAME",
  "SANDBOX_RELEASE",
  "SANDBOX_SLOT",
] as const;

/** Integrations a sandbox never reaches, so their development defaults never apply to it. */
const INTEGRATION_VARIABLES = [
  "OPENROUTER_API_KEY",
  "BROCCOLI_AI_URL",
  "SLACK_RELAY_URL",
  "BRAND_LOOKUP_URL",
] as const;

const variablesSchema = z.object({
  DATABASE_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^postgres(ql)?$/ })),
  PORT: z.preprocess(blankAsUnset, z.coerce.number().int().min(1).max(65_535).default(3000)),
  LOG_LEVEL: z.preprocess(blankAsUnset, z.enum(LOG_LEVELS).default("info")),
  WEB_DIR: z.preprocess(blankAsUnset, z.string().optional()),
  BROCCOLI_VERSION: z.preprocess(blankAsUnset, z.string().optional()),
  BROCCOLI_MODE: z.preprocess(blankAsUnset, z.enum(MODES).default("self_hosted")),
  DATA_DIR: z.preprocess(blankAsUnset, z.string().default("/data")),
  SELF_HOSTED_RELEASES: z.preprocess(blankAsUnset, z.literal("1").optional()),
  SELF_HOSTED_PUBLIC_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SELF_HOSTED_TRUSTED_PROXY: z.preprocess(
    blankAsUnset,
    z
      .string()
      .trim()
      .refine(
        isTrustedProxy,
        "Must list proxy addresses, CIDRs or loopback, linklocal, uniquelocal",
      )
      .optional(),
  ),
  SELF_HOSTED_AGENT_SLOT_FOLDER: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_AGENT_SANDBOX_RUN_URL: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: z.preprocess(blankAsUnset, z.literal("1").optional()),
  BROCCOLI_AI_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MANAGED_INSTANCE_ID: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_ACCOUNTS_URL: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_MAIL_RELAY_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MANAGED_DISTANCE_RELAY_URL: z.preprocess(
    blankAsUnset,
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  ...managedSandboxVariables,
  ...managedBackups.managedBackupVariables,
  OPENROUTER_API_KEY: z.preprocess(blankAsUnset, z.string().optional()),
  BRAND_LOOKUP_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SLACK_RELAY_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SANDBOX_ID: z.preprocess(blankAsUnset, z.uuid().optional()),
  SANDBOX_RUN_ID: z.preprocess(blankAsUnset, z.uuid().optional()),
  SANDBOX_READOUT_TOKEN: z.preprocess(blankAsUnset, z.string().optional()),
  SANDBOX_NAME: z.preprocess(blankAsUnset, z.string().optional()),
  SANDBOX_RELEASE: z.preprocess(blankAsUnset, z.string().optional()),
  SANDBOX_SLOT: z.preprocess(blankAsUnset, z.enum(SANDBOX_SLOTS).optional()),
  SANDBOX_PUBLIC_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https$/ }).optional()),
  SANDBOX_CHECK_PACKAGES: z.preprocess(blankAsUnset, z.literal("1").optional()),
});

const envSchema = variablesSchema
  // Each mode refuses the other's variables, so no setting has two sources.
  .superRefine((variables, context) => {
    const refuse = (name: string, message: string) =>
      context.addIssue({ code: "custom", path: [name], message });
    const refuseSet = (names: readonly (keyof typeof variables)[], message: string) => {
      for (const name of names) {
        if (variables[name] !== undefined) refuse(name, message);
      }
    };
    for (const mode of MODES) {
      if (variables.BROCCOLI_MODE === mode) continue;
      const prefix = `${mode.toUpperCase()}_`;
      const modeOnly = variablesSchema.keyof().options.filter((name) => name.startsWith(prefix));
      refuseSet(modeOnly, `Only for BROCCOLI_MODE=${mode}`);
    }
    if (variables.BROCCOLI_MODE === "self_hosted") checkSelfHostedSlot(variables, refuse);
    if (variables.BROCCOLI_MODE === "managed") {
      checkManagedSandboxes(variables, refuse);
      managedBackups.checkManagedBackups(variables, refuse);
      // A managed instance asks Broccoli AI with its instance credential, never a key of its own.
      refuseSet(["OPENROUTER_API_KEY"], "Only for BROCCOLI_MODE=self_hosted");
      if (variables.MANAGED_INSTANCE_ID === undefined) {
        refuse("MANAGED_INSTANCE_ID", "Required when BROCCOLI_MODE=managed");
      }
      if (accountsOrigin(variables.MANAGED_ACCOUNTS_URL) === null) {
        refuse("MANAGED_ACCOUNTS_URL", "Must be an https origin without a path");
      }
    }
    if (variables.BROCCOLI_MODE === "sandbox") {
      refuseSet(INTEGRATION_VARIABLES, "Not in BROCCOLI_MODE=sandbox");
      const publicUrl = variables.SANDBOX_PUBLIC_URL;
      if (publicUrl !== undefined && parseOrigin(publicUrl) === null) {
        refuse("SANDBOX_PUBLIC_URL", "Must be an https origin without a path");
      }
      for (const name of SANDBOX_VARIABLES) {
        if (variables[name] === undefined) refuse(name, "Required when BROCCOLI_MODE=sandbox");
      }
    }
  })
  .transform((variables): Env => ({
    databaseUrl: variables.DATABASE_URL,
    port: variables.PORT,
    logLevel: variables.LOG_LEVEL,
    webDir: variables.WEB_DIR,
    version: variables.BROCCOLI_VERSION,
    deployment: deploymentOf(variables),
    openRouterKey: variables.OPENROUTER_API_KEY ?? null,
    broccoliAiUrl: inSandbox(variables)
      ? null
      : (variables.BROCCOLI_AI_URL ?? DEFAULT_BROCCOLI_AI_URL),
    dataDir: variables.DATA_DIR,
    brandLookupUrl: variables.BRAND_LOOKUP_URL ?? null,
    slackRelayUrl: inSandbox(variables)
      ? null
      : (variables.SLACK_RELAY_URL ?? DEFAULT_SLACK_RELAY_URL),
  }));

type EnvVariables = z.infer<typeof variablesSchema>;

function inSandbox(variables: EnvVariables): boolean {
  return variables.BROCCOLI_MODE === "sandbox";
}

function deploymentOf(variables: EnvVariables): Deployment {
  switch (variables.BROCCOLI_MODE) {
    case "managed":
      return {
        mode: "managed",
        instanceId: variables.MANAGED_INSTANCE_ID!,
        accountsOrigin: accountsOrigin(variables.MANAGED_ACCOUNTS_URL)!,
        mailRelayUrl: variables.MANAGED_MAIL_RELAY_URL ?? DEFAULT_MAIL_RELAY_URL,
        distanceRelayUrl: variables.MANAGED_DISTANCE_RELAY_URL,
        sandboxes: managedSandboxEnv(variables),
        ...managedBackups.managedBackupEnv(variables),
        ...(variables.MANAGED_SANDBOX_SLOT_REQUESTS && { sandboxSlotRequests: true as const }),
      };
    case "sandbox":
      return {
        mode: "sandbox",
        sandboxId: variables.SANDBOX_ID!,
        runId: variables.SANDBOX_RUN_ID!,
        readoutToken: variables.SANDBOX_READOUT_TOKEN!,
        name: variables.SANDBOX_NAME!,
        release: variables.SANDBOX_RELEASE!,
        slot: variables.SANDBOX_SLOT!,
        publicUrl: variables.SANDBOX_PUBLIC_URL && parseOrigin(variables.SANDBOX_PUBLIC_URL)!,
        ...(variables.SANDBOX_CHECK_PACKAGES && { checkPackages: true as const }),
      };
    case "self_hosted":
      return {
        mode: "self_hosted",
        ...(variables.SELF_HOSTED_RELEASES === "1" && { supervisedReleases: true }),
        publicUrl: variables.SELF_HOSTED_PUBLIC_URL,
        trustedProxy: variables.SELF_HOSTED_TRUSTED_PROXY,
        agentSlotFolder: variables.SELF_HOSTED_AGENT_SLOT_FOLDER,
        agentSandboxRunUrl: normalizedRunUrl(variables),
        ...(agentRunsNeedSharedSite(variables) && { agentSandboxSharedSite: true }),
      };
  }
}

function normalizedRunUrl(variables: EnvVariables): string | undefined {
  const runUrl = variables.SELF_HOSTED_AGENT_SANDBOX_RUN_URL;
  const read = runUrl && readSlotRunUrl(variables, runUrl);
  return read && "normalized" in read ? read.normalized : undefined;
}

/** The slot's run URL as `readRunUrl` reads it. */
function readSlotRunUrl(variables: EnvVariables, runUrl: string) {
  return readRunUrl(runUrl, variables.SELF_HOSTED_PUBLIC_URL, PUBLIC_SUFFIX_SITES, {
    sharedSite: agentRunsShareSite(variables),
  });
}

function agentRunsShareSite(variables: EnvVariables): boolean {
  return variables.SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE === "1";
}

/**
 * Sharing is allowed and the agent run URL needs it; under a private public suffix each run keeps
 * its own site.
 */
function agentRunsNeedSharedSite(variables: EnvVariables): boolean {
  const runUrl = variables.SELF_HOSTED_AGENT_SANDBOX_RUN_URL;
  if (!agentRunsShareSite(variables) || runUrl === undefined) return false;
  const ownSite = { sharedSite: false };
  return (
    "problem" in readRunUrl(runUrl, variables.SELF_HOSTED_PUBLIC_URL, PUBLIC_SUFFIX_SITES, ownSite)
  );
}

/**
 * The slot's run URL must be usable and live must not sit on the slot's port, which would get its
 * sign-in links.
 */
function checkSelfHostedSlot(
  variables: EnvVariables,
  refuse: (name: string, message: string) => void,
): void {
  const runUrl = variables.SELF_HOSTED_AGENT_SANDBOX_RUN_URL;
  if (runUrl !== undefined) {
    const read = readSlotRunUrl(variables, runUrl);
    if ("problem" in read) refuse("SELF_HOSTED_AGENT_SANDBOX_RUN_URL", read.problem);
  }
  if (agentRunsShareSite(variables) && variables.SELF_HOSTED_AGENT_SANDBOX_RUN_URL === undefined) {
    refuse("SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE", "Needs SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  }
  const publicUrl = variables.SELF_HOSTED_PUBLIC_URL;
  if (publicUrl && Number(new URL(publicUrl).port) === SLOT_PORTS.AGENT) {
    refuse("SELF_HOSTED_PUBLIC_URL", `Must not use the agent slot's port (${SLOT_PORTS.AGENT})`);
  }
}

function accountsOrigin(url: string | undefined): string | null {
  return parseOrigin(url ?? DEFAULT_ACCOUNTS_URL);
}

/** Reads and validates the environment; throws one error listing every problem. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
