import { resolve } from "node:path";
import { z } from "zod";

import { parseOrigin } from "../utils";
import * as managedBackups from "./managedBackupEnv";
import {
  checkManagedSandboxes,
  managedSandboxEnv,
  managedSandboxVariableNames,
  managedSandboxVariables,
  type ManagedSandboxEnv,
} from "./managedSandboxEnv";
import {
  PUBLIC_SUFFIX_SITES,
  readRunUrl,
  runUrlsOverlap,
  SANDBOX_SLOTS,
  SELF_HOSTED_SANDBOX_SLOTS,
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
  /** The people slot's socket folder, as the agent slot's; unset serves no people slot. */
  peopleSlotFolder?: string;
  /** The people slot's run URL, as the agent slot's. */
  peopleSandboxRunUrl?: string;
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
  /** Broccoli's mail relay, which sends the instance's email. */
  mailRelayUrl: string;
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
}

export interface Env {
  databaseUrl: string;
  port: number;
  logLevel: LogLevel;
  /** Folder of the built web app to serve; unset serves only the API. */
  webDir?: string;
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

const MANAGED_VARIABLES = [
  "MANAGED_INSTANCE_ID",
  "MANAGED_ACCOUNTS_URL",
  "MANAGED_MAIL_RELAY_URL",
  ...managedSandboxVariableNames,
  ...managedBackups.managedBackupVariableNames,
] as const;

const SELF_HOSTED_VARIABLES = [
  "SELF_HOSTED_RELEASES",
  "SELF_HOSTED_PUBLIC_URL",
  "SELF_HOSTED_AGENT_SLOT_FOLDER",
  "SELF_HOSTED_AGENT_SANDBOX_RUN_URL",
  "SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE",
  "SELF_HOSTED_PEOPLE_SLOT_FOLDER",
  "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL",
] as const;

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
  BROCCOLI_MODE: z.preprocess(blankAsUnset, z.enum(MODES).default("self_hosted")),
  DATA_DIR: z.preprocess(blankAsUnset, z.string().default("/data")),
  SELF_HOSTED_RELEASES: z.preprocess(blankAsUnset, z.literal("1").optional()),
  SELF_HOSTED_PUBLIC_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SELF_HOSTED_AGENT_SLOT_FOLDER: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_AGENT_SANDBOX_RUN_URL: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: z.preprocess(blankAsUnset, z.literal("1").optional()),
  SELF_HOSTED_PEOPLE_SLOT_FOLDER: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: z.preprocess(blankAsUnset, z.string().optional()),
  BROCCOLI_AI_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MANAGED_INSTANCE_ID: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_ACCOUNTS_URL: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_MAIL_RELAY_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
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
    if (variables.BROCCOLI_MODE !== "sandbox") {
      refuseSet([...SANDBOX_VARIABLES, "SANDBOX_PUBLIC_URL"], "Only for BROCCOLI_MODE=sandbox");
    }
    if (variables.BROCCOLI_MODE !== "managed") {
      refuseSet(MANAGED_VARIABLES, "Only for BROCCOLI_MODE=managed");
    }
    if (variables.BROCCOLI_MODE !== "self_hosted") {
      refuseSet(SELF_HOSTED_VARIABLES, "Only for BROCCOLI_MODE=self_hosted");
    }
    if (variables.BROCCOLI_MODE === "self_hosted") refuseSharedSlots(variables, refuse);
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
      };
    case "self_hosted":
      return {
        mode: "self_hosted",
        ...(variables.SELF_HOSTED_RELEASES === "1" && { supervisedReleases: true }),
        publicUrl: variables.SELF_HOSTED_PUBLIC_URL,
        agentSlotFolder: variables.SELF_HOSTED_AGENT_SLOT_FOLDER,
        agentSandboxRunUrl: normalizedRunUrl(variables, "SELF_HOSTED_AGENT_SANDBOX_RUN_URL"),
        ...(agentRunsNeedSharedSite(variables) && { agentSandboxSharedSite: true }),
        peopleSlotFolder: variables.SELF_HOSTED_PEOPLE_SLOT_FOLDER,
        peopleSandboxRunUrl: normalizedRunUrl(variables, "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL"),
      };
  }
}

type RunUrlVariable = "SELF_HOSTED_AGENT_SANDBOX_RUN_URL" | "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL";

function normalizedRunUrl(variables: EnvVariables, name: RunUrlVariable): string | undefined {
  const runUrl = variables[name];
  const read = runUrl && readSlotRunUrl(variables, name, runUrl);
  return read && "normalized" in read ? read.normalized : undefined;
}

/** The slot's run URL as `readRunUrl` reads it; only the agent slot's runs may share a site. */
function readSlotRunUrl(variables: EnvVariables, name: RunUrlVariable, runUrl: string) {
  const sharedSite = name === "SELF_HOSTED_AGENT_SANDBOX_RUN_URL" && agentRunsShareSite(variables);
  return readRunUrl(runUrl, variables.SELF_HOSTED_PUBLIC_URL, PUBLIC_SUFFIX_SITES, { sharedSite });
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
 * Each slot's run URL must be usable, and the slots apart from each other and from live: one socket
 * folder would let one runner claim the other slot's runs, overlapping run URLs would confuse their
 * runs' sites, and live on a slot port would get that slot's sign-in links.
 */
function refuseSharedSlots(
  variables: EnvVariables,
  refuse: (name: string, message: string) => void,
): void {
  for (const name of [
    "SELF_HOSTED_AGENT_SANDBOX_RUN_URL",
    "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL",
  ] as const) {
    const runUrl = variables[name];
    if (runUrl === undefined) continue;
    const read = readSlotRunUrl(variables, name, runUrl);
    if ("problem" in read) refuse(name, read.problem);
  }
  if (agentRunsShareSite(variables) && variables.SELF_HOSTED_AGENT_SANDBOX_RUN_URL === undefined) {
    refuse("SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE", "Needs SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  }
  const {
    SELF_HOSTED_AGENT_SLOT_FOLDER: agentFolder,
    SELF_HOSTED_PEOPLE_SLOT_FOLDER: peopleFolder,
  } = variables;
  if (agentFolder && peopleFolder && resolve(agentFolder) === resolve(peopleFolder)) {
    refuse("SELF_HOSTED_PEOPLE_SLOT_FOLDER", "Must differ from SELF_HOSTED_AGENT_SLOT_FOLDER");
  }
  const publicUrl = variables.SELF_HOSTED_PUBLIC_URL;
  const slotPorts: readonly number[] = SELF_HOSTED_SANDBOX_SLOTS.map((slot) => SLOT_PORTS[slot]);
  if (publicUrl && slotPorts.includes(Number(new URL(publicUrl).port))) {
    const ports = `${SLOT_PORTS.PEOPLE} or ${SLOT_PORTS.AGENT}`;
    refuse("SELF_HOSTED_PUBLIC_URL", `Must not use a sandbox slot's port (${ports})`);
  }
  const agentRunUrl = normalizedRunUrl(variables, "SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  const peopleRunUrl = normalizedRunUrl(variables, "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL");
  if (agentRunUrl && peopleRunUrl && runUrlsOverlap(agentRunUrl, peopleRunUrl)) {
    refuse(
      "SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL",
      "Must not overlap SELF_HOSTED_AGENT_SANDBOX_RUN_URL",
    );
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
