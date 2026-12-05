import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createLogger,
  createModules,
  loadEnv,
  MigrationFailed,
  migrationExitCode,
  type Env,
  type SandboxUrls,
  type SelfHostedSlot,
  selfHostedSlots,
  startServer,
} from "@broccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { optionalModules } from "./modules";

const env = loadEnv();
const logger = createLogger(env.logLevel);
const deployment = env.deployment;
const server = await startServer(
  env,
  logger,
  (core, sandboxes) =>
    createModules(core, {
      sandboxes,
      deployment,
      brandLookupUrl: env.brandLookupUrl,
      slack:
        env.slackRelayUrl === null
          ? null
          : { relayUrl: env.slackRelayUrl, apiUrl: "https://slack.com/api" },
      openRouter: { url: "https://openrouter.ai/api", key: env.openRouterKey },
      broccoliAiUrl: env.broccoliAiUrl,
      resendApiUrl: "https://api.resend.com",
      modules: optionalModules(ENABLED_MODULES),
    }),
  {
    // Live lists its sandboxes even without slots, so only a sandbox composes none.
    slots:
      deployment.mode === "sandbox"
        ? undefined
        : selfHostedSlots({
            ...slotSettings(deployment),
            release: releaseIdentity(),
            prepareCommand: entryCommand("sandboxPrepare"),
          }),
  },
).catch(stopOnFailedMigrations);

if (server) {
  logger.info({ url: server.url }, "Broccoli API listening");
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      logger.info({ signal }, "Shutting down");
      server.stop().catch((error: unknown) => {
        logger.error({ err: error }, "Shutdown failed");
        process.exitCode = 1;
      });
    });
  }
}

/** Ends the process for a failing or incomplete journal, its code by reason; other start errors stay unhandled. */
function stopOnFailedMigrations(error: unknown): undefined {
  if (!(error instanceof MigrationFailed)) {
    throw error;
  }
  const { journal, moduleId, reason, sqlState, missingTag } = error;
  logger.fatal(
    { journal, moduleId, reason, sqlState, missingTag },
    "Start stopped; migrations failed",
  );
  process.exitCode = migrationExitCode(reason);
  return undefined;
}

/** The slots whose socket folders Compose shares with live, and their addresses; none when managed. */
function slotSettings(deployment: Exclude<Env["deployment"], { mode: "sandbox" }>): {
  slots: SelfHostedSlot[];
  sandboxUrls: SandboxUrls;
  publicUrl?: string;
} {
  if (deployment.mode !== "self_hosted") {
    return { slots: [], sandboxUrls: {} };
  }
  const { agentSlotFolder, peopleSlotFolder, sandboxUrls = {}, publicUrl } = deployment;
  const slots: SelfHostedSlot[] = [];
  if (agentSlotFolder !== undefined) slots.push({ slot: "AGENT", slotFolder: agentSlotFolder });
  if (peopleSlotFolder !== undefined) slots.push({ slot: "PEOPLE", slotFolder: peopleSlotFolder });
  return { slots, sandboxUrls, publicUrl };
}

/** This package's version, which new sandboxes record as their release. */
function releaseIdentity(): string {
  const manifest = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}

/** Runs another entry of this package the way this one runs, from sources or from `dist`. */
function entryCommand(entry: string): string[] {
  const file = fileURLToPath(new URL(`./${entry}${extname(import.meta.url)}`, import.meta.url));
  return [process.execPath, ...process.execArgv, file];
}
