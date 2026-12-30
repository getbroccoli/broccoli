// Starts the image's server, as `main.ts` does, with one module package from its file store: a QA
// fixture, never shipped. Arguments: the module's id and version, the stored file's id, and the
// package's digest, `sha256:` and its lowercase hex SHA-256.
import {
  createFileStorageService,
  createLogger,
  createModulePackageLoader,
  createModules,
  loadEnv,
  ModulePackageRefused,
  startServer,
} from "@getbroccoli/api";
import { timeOffMigrations, timeOffModule } from "@getbroccoli/module-time-off";

const [moduleId, version, fileId, digest] = process.argv.slice(2);
if (digest === undefined) {
  process.stderr.write(
    "Usage: node startWithPackage.mjs <moduleId> <version> <stored file id> sha256:<hex>\n",
  );
  process.exit(2);
}
const env = loadEnv();
const logger = createLogger(env.logLevel);
const fileStorage = createFileStorageService();
let removeStaging = async () => {};
try {
  const server = await startServer(env, logger, async (core) => {
    const loaded = await createModulePackageLoader({
      dataDir: env.dataDir,
      readFile: (id) => fileStorage.readFile(core.orm, id).then((file) => file?.content ?? null),
      logger,
    }).load([{ moduleId, version, digest, fileId }]);
    removeStaging = loaded.removeStaging;
    return createModules(core, {
      deployment: env.deployment,
      brandLookupUrl: env.brandLookupUrl,
      slack: { relayUrl: env.slackRelayUrl, apiUrl: "https://slack.com/api" },
      openRouter: { url: "https://openrouter.ai/api", key: env.openRouterKey },
      broccoliAiUrl: env.broccoliAiUrl,
      resendApiUrl: "https://api.resend.com",
      googleRoutesUrl: "https://routes.googleapis.com",
      ecbHistoryUrl: null,
      release: "qa",
      modules: [{ definition: timeOffModule, migrations: timeOffMigrations }, ...loaded.modules],
    });
  });
  logger.info({ url: server.url }, "Broccoli API listening");
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      server
        .stop()
        .then(removeStaging)
        .catch((error) => {
          logger.error({ err: error }, "Shutdown failed");
          process.exitCode = 1;
        });
    });
  }
} catch (error) {
  await removeStaging();
  if (!(error instanceof ModulePackageRefused)) throw error;
  // The message names only the selection; the cause may carry archive text.
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
