import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  configuredCandidateAdmission,
  createLogger,
  createModules,
  loadEnv,
  loadPackagedReleaseIdentity,
  loadSandboxPackages,
  managedSlotsConfiguration,
  MigrationFailed,
  migrationExitCode,
  modulePackageCatalog,
  selfHostedSlots,
  startServer,
} from "@broccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { optionalModules } from "./modules";

const env = loadEnv();
const logger = createLogger(env.logLevel);
const deployment = env.deployment;
const selfHosted = deployment.mode === "self_hosted" ? deployment : undefined;
const release = releaseVersion();
const releaseIdentity = loadPackagedReleaseIdentity(import.meta.url, env.webDir);
const managedSandboxes = deployment.mode === "managed" ? deployment.sandboxes : undefined;
const slotConfiguration = selfHosted
  ? {
      slots: [
        {
          slot: "AGENT" as const,
          slotFolder: selfHosted.agentSlotFolder,
          runUrl: selfHosted.agentSandboxRunUrl,
        },
        {
          slot: "PEOPLE" as const,
          slotFolder: selfHosted.peopleSlotFolder,
          runUrl: selfHosted.peopleSandboxRunUrl,
        },
      ].flatMap(({ slot, slotFolder, runUrl }) =>
        slotFolder === undefined
          ? []
          : [{ slot, slotFolder, site: runUrl ? { runUrl } : undefined }],
      ),
    }
  : managedSandboxes
    ? managedSlotsConfiguration(managedSandboxes, logger)
    : { slots: [] };
const sandboxSlots =
  slotConfiguration.slots.length === 0
    ? undefined
    : selfHostedSlots({
        ...slotConfiguration,
        release,
        releaseIdentity,
        prepareCommand: entryCommand("sandboxPrepare"),
        publicUrl: selfHosted?.publicUrl,
        admission: configuredCandidateAdmission(deployment),
        packages: modulePackageCatalog,
      });
const server = await startServer(
  env,
  logger,
  async (core) => {
    // Only a sandbox loads packages: those of its run's build. Its staging ends with its run folder.
    const loaded = await loadSandboxPackages({ deployment, dataDir: env.dataDir, logger });
    return createModules(core, {
      deployment,
      brandLookupUrl: env.brandLookupUrl,
      slack:
        env.slackRelayUrl === null
          ? null
          : { relayUrl: env.slackRelayUrl, apiUrl: "https://slack.com/api" },
      openRouter: { url: "https://openrouter.ai/api", key: env.openRouterKey },
      broccoliAiUrl: env.broccoliAiUrl,
      resendApiUrl: "https://api.resend.com",
      modules: [...optionalModules(ENABLED_MODULES), ...loaded.modules],
      sandboxes: sandboxSlots?.sandboxes(core),
      sandboxReadouts: sandboxSlots?.readouts(core),
      release,
      releaseIdentity,
    });
  },
  { slots: sandboxSlots?.slots },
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

/** This package's version, which new sandboxes record as their release. */
function releaseVersion(): string {
  const manifest = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}

/** Runs another entry of this package the way this one runs, from sources or from `dist`. */
function entryCommand(entry: string): string[] {
  const file = fileURLToPath(new URL(`./${entry}${extname(import.meta.url)}`, import.meta.url));
  return [process.execPath, ...process.execArgv, file];
}
