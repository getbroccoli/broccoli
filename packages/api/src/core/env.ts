import { resolve } from "node:path";
import { z } from "zod";

import { parseHttpOrigin, parseOrigin } from "../utils";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

const MODES = ["self_hosted", "managed", "sandbox"] as const;

/**
 * Self-hosted installs create their owner on first visit; managed ones through the sign-in service;
 * a sandbox runs a build on its own database for a live instance, which signs people in by link.
 */
export type Mode = (typeof MODES)[number];

/** The sandbox slots, as the sandboxes' `SANDBOX_SLOTS`; settings import nothing else of Broccoli. */
const SANDBOX_SLOTS = ["AGENT", "PEOPLE"] as const;
type SandboxSlot = (typeof SANDBOX_SLOTS)[number];

/** How this installation runs; each mode carries only its own settings. */
export type Deployment = SelfHostedDeployment | ManagedDeployment | SandboxDeployment;

export interface SelfHostedDeployment {
  mode: "self_hosted";
  /** The address browsers use; unset means it is taken from each request. */
  publicUrl?: string;
  /** The agent slot's socket folder Compose shares with its runner; unset serves no agent slot. */
  agentSlotFolder?: string;
  /** The people slot's socket folder Compose shares with its runner; unset serves no people slot. */
  peopleSlotFolder?: string;
  /** The slot addresses the admin set; an unset slot is live's host on the slot's port. */
  sandboxUrls?: Partial<Record<SandboxSlot, string>>;
}

/** The public accounts service; dev and tests point `MANAGED_ACCOUNTS_URL` elsewhere. */
export const DEFAULT_ACCOUNTS_URL = "https://accounts.getbroccoli.com";

/** Boot settings of a managed instance: the trust anchor for its signed init. */
export interface ManagedDeployment {
  mode: "managed";
  /** The pool slot; init tokens are addressed to `instance:<instanceId>`. */
  instanceId: string;
  /** Issuer of init tokens and sign-in tickets; its keys are at `/.well-known/jwks.json`. */
  accountsOrigin: string;
  /** Broccoli's mail relay, which sends the instance's email. */
  mailRelayUrl: string;
}

/** A sandbox started by its live instance's runner, which fixes every value. */
export interface SandboxDeployment {
  mode: "sandbox";
  sandboxId: string;
  runId: string;
  name: string;
  /** The release this sandbox runs, shown on its banner. */
  release: string;
  /** The slot it runs in, which names its cookies. */
  slot: SandboxSlot;
  /** The origin browsers use, when live's configuration fixes it; unset takes it from each request. */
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
] as const;

const SANDBOX_VARIABLES = [
  "SANDBOX_ID",
  "SANDBOX_RUN_ID",
  "SANDBOX_NAME",
  "SANDBOX_RELEASE",
  "SANDBOX_SLOT",
] as const;

const SELF_HOSTED_VARIABLES = [
  "SELF_HOSTED_PUBLIC_URL",
  "SELF_HOSTED_AGENT_SLOT_FOLDER",
  "SELF_HOSTED_PEOPLE_SLOT_FOLDER",
  "SELF_HOSTED_SANDBOX_URL",
  "SELF_HOSTED_AGENT_SANDBOX_URL",
] as const;

/** Addresses that must be bare http or https origins. */
const ORIGIN_VARIABLES = [
  "SELF_HOSTED_SANDBOX_URL",
  "SELF_HOSTED_AGENT_SANDBOX_URL",
  "SANDBOX_PUBLIC_URL",
] as const;
const NOT_AN_ORIGIN = "Must be an http or https origin without a path";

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
  SELF_HOSTED_PUBLIC_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SELF_HOSTED_AGENT_SLOT_FOLDER: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_PEOPLE_SLOT_FOLDER: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_SANDBOX_URL: z.preprocess(blankAsUnset, z.string().optional()),
  SELF_HOSTED_AGENT_SANDBOX_URL: z.preprocess(blankAsUnset, z.string().optional()),
  BROCCOLI_AI_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MANAGED_INSTANCE_ID: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_ACCOUNTS_URL: z.preprocess(blankAsUnset, z.string().optional()),
  MANAGED_MAIL_RELAY_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  OPENROUTER_API_KEY: z.preprocess(blankAsUnset, z.string().optional()),
  BRAND_LOOKUP_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SLACK_RELAY_URL: z.preprocess(blankAsUnset, z.url({ protocol: /^https?$/ }).optional()),
  SANDBOX_ID: z.preprocess(blankAsUnset, z.uuid().optional()),
  SANDBOX_RUN_ID: z.preprocess(blankAsUnset, z.uuid().optional()),
  SANDBOX_NAME: z.preprocess(blankAsUnset, z.string().optional()),
  SANDBOX_RELEASE: z.preprocess(blankAsUnset, z.string().optional()),
  SANDBOX_SLOT: z.preprocess(blankAsUnset, z.enum(SANDBOX_SLOTS).optional()),
  SANDBOX_PUBLIC_URL: z.preprocess(blankAsUnset, z.string().optional()),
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
    for (const name of ORIGIN_VARIABLES) {
      const value = variables[name];
      if (value !== undefined && parseHttpOrigin(value) === null) refuse(name, NOT_AN_ORIGIN);
    }
    refuseLiveAddressForSlots(variables, refuse);
    const {
      SELF_HOSTED_AGENT_SLOT_FOLDER: agentFolder,
      SELF_HOSTED_PEOPLE_SLOT_FOLDER: peopleFolder,
    } = variables;
    // One folder would put both control sockets on one path, so one runner would claim the other slot's runs.
    if (agentFolder && peopleFolder && resolve(agentFolder) === resolve(peopleFolder)) {
      refuse("SELF_HOSTED_PEOPLE_SLOT_FOLDER", "Must differ from SELF_HOSTED_AGENT_SLOT_FOLDER");
    }
    if (variables.BROCCOLI_MODE === "managed") {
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
      };
    case "sandbox":
      return {
        mode: "sandbox",
        sandboxId: variables.SANDBOX_ID!,
        runId: variables.SANDBOX_RUN_ID!,
        name: variables.SANDBOX_NAME!,
        release: variables.SANDBOX_RELEASE!,
        slot: variables.SANDBOX_SLOT!,
        publicUrl: originOf(variables.SANDBOX_PUBLIC_URL),
      };
    case "self_hosted":
      return {
        mode: "self_hosted",
        publicUrl: variables.SELF_HOSTED_PUBLIC_URL,
        agentSlotFolder: variables.SELF_HOSTED_AGENT_SLOT_FOLDER,
        peopleSlotFolder: variables.SELF_HOSTED_PEOPLE_SLOT_FOLDER,
        sandboxUrls: definedOnly({
          PEOPLE: originOf(variables.SELF_HOSTED_SANDBOX_URL),
          AGENT: originOf(variables.SELF_HOSTED_AGENT_SANDBOX_URL),
        }),
      };
  }
}

/** A slot never shares live's origin, nor the other slot's, so their cookies and pages stay apart. */
function refuseLiveAddressForSlots(
  variables: EnvVariables,
  refuse: (name: string, message: string) => void,
): void {
  const live = originOf(variables.SELF_HOSTED_PUBLIC_URL);
  const people = originOf(variables.SELF_HOSTED_SANDBOX_URL);
  const agent = originOf(variables.SELF_HOSTED_AGENT_SANDBOX_URL);
  if (live !== undefined && people === live) {
    refuse("SELF_HOSTED_SANDBOX_URL", "Must differ from SELF_HOSTED_PUBLIC_URL");
  }
  if (live !== undefined && agent === live) {
    refuse("SELF_HOSTED_AGENT_SANDBOX_URL", "Must differ from SELF_HOSTED_PUBLIC_URL");
  }
  if (people !== undefined && agent === people) {
    refuse("SELF_HOSTED_AGENT_SANDBOX_URL", "Must differ from SELF_HOSTED_SANDBOX_URL");
  }
}

/** The origin of an http or https address; undefined when unset or not one. */
function originOf(url: string | undefined): string | undefined {
  return (url && parseHttpOrigin(url)) ?? undefined;
}

function definedOnly<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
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
