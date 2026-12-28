import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";
import { type Decisions, DecisionsError } from "@getbroccoli/sdk/ai";

import type { Deployment } from "../../env";
import {
  checkOpenRouterKey,
  createBroccoliAiSession,
  createResolvedDecisions,
  type BroccoliAiSession,
  type DecisionsSource,
  type OriginalFileRead,
} from "../../../integrations/ai";
import {
  createReceiptReadingClient,
  type ReceiptReadingClient,
  type ReceiptSource,
} from "../../../integrations/receipts";
import { instanceRepository } from "../db";
import { aiConfig, type AiConfig, type AiSource, type SavedAiSource } from "../domain";
import { createBroccoliAiTokensService } from "./broccoliAiTokensService";
import { readInstanceCredential } from "./instanceCredential";

/**
 * Where the instance sends AI decisions: the owner's choice on a self-hosted instance, Broccoli AI
 * with its instance credential on a managed one, which offers no choice.
 */
export interface AiSettingsService {
  /** The AI files are read with now; null on a managed instance. */
  read: (ctx: SecurityContext) => Promise<AiConfig | null>;
  /**
   * Checks that the chosen source works, then saves it; a managed instance refuses. Once setup's
   * import is approved it has no file left to read, so only a new or missing key is checked.
   */
  save: (ctx: SecurityContext, choice: AiChoice) => Promise<AiConfig>;
  /** The model Broccoli asks on its own, sent where the settings point at each request. */
  decisions: Decisions;
  /** A model reading a file in full, once the owner allowed it. */
  originalFileReader: OriginalFileReader;
  /** The owner's receipt reading consent and whether this workspace can read receipts. */
  readReceiptReading: (ctx: SecurityContext, db?: Orm | Tx) => Promise<ReceiptReadingSettings>;
  /**
   * Whether setup offers receipt reading already ticked: only until its owner answered, and on a
   * self-hosted instance only at its first setup. Nothing is on until they confirm it.
   */
  suggestsReceiptReading: (ctx: SecurityContext) => Promise<boolean>;
  /** Turns receipt reading on or off; refuses with UNAVAILABLE while it cannot be turned on. */
  setReceiptReading: (ctx: SecurityContext, allowed: boolean) => Promise<ReceiptReadingSettings>;
  /** Reads one receipt through the AI source of the moment. */
  receiptReader: ReceiptReadingClient;
}

/** The owner's consent to read receipts with Broccoli AI, and whether this workspace can. */
export interface ReceiptReadingSettings {
  allowed: boolean;
  available: boolean;
  /** The AI source receipts are read through; null in a sandbox. */
  source: AiSource | null;
}

/** Reads a whole file with the AI the owner chose when allowing it, not the one chosen now. */
export interface OriginalFileReader {
  /** The provider the consent must name, resolved in the caller's transaction; null is managed. */
  readSource(ctx: SecurityContext, tx: Tx): Promise<AiSource | null>;
  /** `source` is the instance's AI source at the owner's consent; null on a managed instance. */
  readOriginalFile(source: AiSource | null, request: OriginalFileRead): Promise<unknown>;
}

/** The owner's choice of AI at setup. */
export interface AiChoice {
  source: AiSource;
  /** Replaces the saved key; blank counts as none. */
  openRouterKey?: string | null;
}

export function createAiSettingsService({
  orm,
  transact,
  secretBox,
  dataDir,
  deployment,
  openRouter,
  broccoliAiUrl,
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  dataDir: string;
  deployment: Deployment;
  /** OpenRouter's API, and `OPENROUTER_API_KEY` or null. */
  openRouter: { url: string; key: string | null };
  /** Null in a sandbox, which makes no AI decisions. */
  broccoliAiUrl: string | null;
}): AiSettingsService {
  const tokens = createBroccoliAiTokensService({ orm, secretBox, dataDir });
  // Broccoli reads its AI source and token for decisions it makes on its own.
  const system = PrincipalSecurityContext.system();
  const readConfig = async (db: Orm | Tx) =>
    aiConfig(await readSavedAiSource(db, secretBox), openRouter.key);
  const managedSource = managedSourceOf(orm, secretBox, broccoliAiUrl);
  const aiSession = createBroccoliAiSession({
    read: () => tokens.read(system),
    save: (token) => tokens.save(system, token),
  });
  const decisions = createResolvedDecisions({
    readSource: async () =>
      deployment.mode === "managed"
        ? managedSource()
        : sourceOf(
            await readConfig(orm),
            broccoliAiUrlOutsideSandbox(broccoliAiUrl),
            openRouter.url,
          ),
    session: aiSession,
  });
  const receiptReading = createReceiptReadingTools({
    orm,
    transact,
    secretBox,
    deployment,
    broccoliAiUrl,
    readConfig,
    session: aiSession,
  });
  return {
    read: async (ctx) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return deployment.mode === "self_hosted" ? readConfig(orm) : null;
    },
    save: async (ctx, { source, openRouterKey }) => {
      ctx.requireOwnIdentity();
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      if (deployment.mode === "managed") {
        throw new ApplicationError("CONFLICT", "A managed instance reads files with its own key.");
      }
      if (deployment.mode === "sandbox") {
        throw new ApplicationError("CONFLICT", "A sandbox makes no AI decisions.");
      }
      if (source === "external_agent") {
        // Choosing the external agent also ends its earlier sessions, which only its module does.
        throw invalidInput([{ field: "source", code: "invalid" }]);
      }
      const givenKey = openRouterKey?.trim() || undefined;
      const { step } = await instanceRepository(orm).readInstance();
      const readsFiles = step !== "owner" && step !== "ready";
      if (source === "openrouter") {
        const key = givenKey ?? (await readConfig(orm)).openRouterKey?.key ?? null;
        if (readsFiles || givenKey || key === null) await checkOpenRouter(openRouter.url, key);
      } else if (readsFiles) {
        await checkBroccoliAi(() =>
          decisions.prepareBroccoliAi(broccoliAiUrlOutsideSandbox(broccoliAiUrl)),
        );
      }
      await transact((tx) =>
        instanceRepository(tx).storeAiSource(
          source,
          givenKey === undefined ? undefined : secretBox.encrypt(givenKey),
        ),
      );
      return readConfig(orm);
    },
    decisions,
    originalFileReader: {
      readSource: async (ctx, tx) => {
        ctx.requireSetupAccess("MANAGE_WORKSPACE");
        return deployment.mode === "self_hosted" ? (await readConfig(tx)).source : null;
      },
      readOriginalFile: async (source, request) => {
        const config = await readConfig(orm);
        return decisions.readOriginalFile(
          deployment.mode === "managed"
            ? await managedSource()
            : sourceOf(
                source ? { ...config, source } : config,
                broccoliAiUrlOutsideSandbox(broccoliAiUrl),
                openRouter.url,
              ),
          request,
        );
      },
    },
    ...receiptReading,
  };
}

/** Receipt reading's consent, availability and reader, wired to this instance's AI settings. */
function createReceiptReadingTools({
  orm,
  transact,
  secretBox,
  deployment,
  broccoliAiUrl,
  readConfig,
  session,
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  deployment: Deployment;
  broccoliAiUrl: string | null;
  readConfig: (db: Orm | Tx) => Promise<AiConfig>;
  session: BroccoliAiSession;
}): Omit<AiSettingsService, "read" | "save" | "decisions" | "originalFileReader"> {
  const settingsOf = async (db: Orm | Tx): Promise<ReceiptReadingSettings> => {
    const allowed = (await instanceRepository(db).readReceiptReadingAllowedAt()) !== null;
    if (deployment.mode === "sandbox") {
      return { allowed, available: false, source: null };
    }
    if (deployment.mode === "managed") {
      return {
        allowed,
        available: (await readInstanceCredential(db, secretBox)) !== null,
        source: "broccoli_ai",
      };
    }
    const { source } = await readConfig(db);
    return { allowed, available: source === "broccoli_ai", source };
  };
  const receiptSource = async (): Promise<ReceiptSource | null> => {
    if (broccoliAiUrl === null) return null;
    if (deployment.mode === "managed") {
      const credential = await readInstanceCredential(orm, secretBox);
      return credential === null
        ? null
        : { kind: "broccoli_ai_instance", url: broccoliAiUrl, credential };
    }
    if (deployment.mode === "sandbox") return null;
    const { source } = await readConfig(orm);
    return source === "broccoli_ai" ? { kind: "broccoli_ai", url: broccoliAiUrl } : null;
  };
  return {
    readReceiptReading: async (ctx, db = orm) => {
      ctx.requireOwnIdentity();
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return settingsOf(db);
    },
    suggestsReceiptReading: async (ctx) => {
      ctx.requireOwnIdentity();
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const { step, aiSource } = await instanceRepository(orm).readInstance();
      const settingUp = deployment.mode === "managed" ? step !== "done" : ctx.isSetupHolder;
      // Answering saves a source, so a saved one means the owner was asked.
      return settingUp && aiSource === null;
    },
    setReceiptReading: async (ctx, allowed) => {
      ctx.requireOwnIdentity();
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return transact(async (tx) => {
        const current = await settingsOf(tx);
        if (allowed && !current.available) {
          throw new ApplicationError(
            "UNAVAILABLE",
            "Receipt reading isn’t available on this workspace yet.",
          );
        }
        const instance = instanceRepository(tx);
        await instance.storeReceiptReadingAllowedAt(allowed ? new Date() : null);
        // A managed owner chooses no source, so their answer saves it: see `suggestsReceiptReading`.
        if (deployment.mode === "managed") await instance.storeAiSource("broccoli_ai");
        return settingsOf(tx);
      });
    },
    receiptReader: createReceiptReadingClient({ readSource: receiptSource, session }),
  };
}

/** The managed instance's own Broccoli AI source, read fresh for each request. */
function managedSourceOf(
  orm: Orm,
  secretBox: SecretBox,
  broccoliAiUrl: string | null,
): () => Promise<DecisionsSource> {
  return async () => {
    const url = broccoliAiUrlOutsideSandbox(broccoliAiUrl);
    const credential = await readInstanceCredential(orm, secretBox);
    if (credential === null) {
      throw new DecisionsError("The instance has no Broccoli AI credential before init", false);
    }
    return { kind: "broccoli_ai_instance", url, credential };
  };
}

/** Broccoli AI's URL; a sandbox has none, so its decisions fail as unavailable instead of calling out. */
function broccoliAiUrlOutsideSandbox(url: string | null): string {
  if (url === null) {
    throw new DecisionsError("A sandbox makes no AI decisions", false);
  }
  return url;
}

async function readSavedAiSource(orm: Orm | Tx, secretBox: SecretBox): Promise<SavedAiSource> {
  const { source, encryptedOpenRouterKey } = await instanceRepository(orm).readAiSource();
  return {
    source,
    openRouterKey:
      encryptedOpenRouterKey === null ? null : secretBox.decrypt(encryptedOpenRouterKey),
  };
}

function sourceOf(config: AiConfig, broccoliAiUrl: string, openRouterUrl: string): DecisionsSource {
  if (config.source === "external_agent") {
    // The owner's external agent answers its files itself; an older file's job has no model.
    throw new DecisionsError("The external agent reads the files", false);
  }
  return config.source === "broccoli_ai"
    ? { kind: "broccoli_ai", url: broccoliAiUrl }
    : openRouterSource(openRouterUrl, config.openRouterKey?.key ?? null);
}

function openRouterSource(url: string, key: string | null): DecisionsSource {
  if (key === null) {
    throw new DecisionsError("OpenRouter has no key", false);
  }
  return { kind: "openrouter", url, key };
}

async function checkOpenRouter(url: string, key: string | null): Promise<void> {
  if (key === null) {
    throw invalidInput([{ field: "openRouterKey", code: "required" }]);
  }
  try {
    await checkOpenRouterKey({ url, key });
  } catch (error) {
    throw refusalOf(error, () => invalidInput([{ field: "openRouterKey", code: "rejected" }]));
  }
}

async function checkBroccoliAi(prepare: () => Promise<void>): Promise<void> {
  try {
    await prepare();
  } catch (error) {
    throw refusalOf(error, (refusal) =>
      refusal.reason === "free_period_used"
        ? invalidInput([{ field: "source", code: "free_period_used" }])
        : unavailable(),
    );
  }
}

/** The payload error for a source's refusal; a retryable one says "try later". */
function refusalOf(error: unknown, final: (refusal: DecisionsError) => ApplicationError): unknown {
  if (!(error instanceof DecisionsError)) {
    return error;
  }
  return error.retryable ? unavailable() : final(error);
}

function unavailable(): ApplicationError {
  return new ApplicationError("UNAVAILABLE", "The AI service could not be reached. Try again.");
}
