import { createLogger, createModules, loadEnv, MigrationFailed, startServer } from "@broccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { optionalModules } from "./modules";

const env = loadEnv();
const logger = createLogger(env.logLevel);
const server = await startServer(env, logger, (core) =>
  createModules(core, {
    deployment: env.deployment,
    brandLookupUrl: env.brandLookupUrl,
    slack: { relayUrl: env.slackRelayUrl, apiUrl: "https://slack.com/api" },
    openRouter: { url: "https://openrouter.ai/api", key: env.openRouterKey },
    broccoliAiUrl: env.broccoliAiUrl,
    resendApiUrl: "https://api.resend.com",
    modules: optionalModules(ENABLED_MODULES),
  }),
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

/** Ends the process with code 1 for a failing or incomplete journal; other start errors stay unhandled. */
function stopOnFailedMigrations(error: unknown): undefined {
  if (!(error instanceof MigrationFailed)) {
    throw error;
  }
  const { journal, moduleId, reason, sqlState, missingTag } = error;
  logger.fatal(
    { journal, moduleId, reason, sqlState, missingTag },
    "Start stopped; migrations failed",
  );
  process.exitCode = 1;
  return undefined;
}
