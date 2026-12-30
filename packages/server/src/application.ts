import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  acquireJobOwner,
  checkModules,
  configuredCandidateAdmission,
  createLiveSettingsExporter,
  createLogger,
  createModules,
  LiveBuildStartupError,
  loadEnv,
  loadLiveBuildPackages,
  loadPackagedReleaseIdentity,
  loadSandboxPackages,
  loadStoredBuildPackages,
  managedSlotsConfiguration,
  MigrationFailed,
  migrationExitCode,
  modulePackageCatalog,
  ModulePackageRefused,
  liveDatabaseCopy,
  recordModuleStartFailure,
  reportRefusedDefinition,
  selfHostedSlots,
  sqlStateOf,
  startServer,
} from "@getbroccoli/api";

import { timeOffSandboxSeed } from "@getbroccoli/module-time-off";

import { optionalModules } from "./modules";

// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: it wires and starts each part in order.
export async function startApplication(entryUrl: string) {
  const env = loadEnv();
  const logger = createLogger(env.logLevel);
  const deployment = env.deployment;
  const selfHosted = deployment.mode === "self_hosted" ? deployment : undefined;
  const managed = deployment.mode === "managed" ? deployment.sandboxes : undefined;
  if (selfHosted?.agentSandboxSharedSite) {
    logger.warn({ slot: "AGENT" }, "Agent sandbox runs share one browser site");
  }
  const release = releaseVersion(entryUrl, env.version);
  const releaseIdentity = loadPackagedReleaseIdentity(entryUrl, env.webDir);
  const canRelease =
    selfHosted?.supervisedReleases === true ||
    (deployment.mode === "managed" && deployment.releaseBackups !== undefined);
  const supervisedRelease = canRelease && releaseIdentity !== undefined;
  const managedConfiguration = managed ? managedSlotsConfiguration(managed, logger) : undefined;
  const slotSetups = selfHosted
    ? [
        {
          slot: "AGENT" as const,
          slotFolder: selfHosted.agentSlotFolder,
          site:
            selfHosted.agentSandboxRunUrl === undefined
              ? undefined
              : {
                  runUrl: selfHosted.agentSandboxRunUrl,
                  sharedSite: selfHosted.agentSandboxSharedSite === true,
                },
        },
      ].flatMap(({ slotFolder, ...setup }) =>
        slotFolder === undefined ? [] : [{ ...setup, slotFolder }],
      )
    : (managedConfiguration?.slots ?? []);
  const sandboxSlots =
    slotSetups.length === 0
      ? undefined
      : selfHostedSlots({
          slots: slotSetups,
          ...(managedConfiguration ? { databases: managedConfiguration.databases } : {}),
          release,
          releaseIdentity,
          prepareCommand: entryCommand("sandboxPrepare", entryUrl),
          exportLiveSettings: (orm) => createLiveSettingsExporter(orm, timeOffSandboxSeed),
          copyLive: liveDatabaseCopy(env.databaseUrl),
          publicUrl: selfHosted?.publicUrl,
          admission: configuredCandidateAdmission(deployment),
          packages: modulePackageCatalog,
        });
  let removeLiveStaging: (() => Promise<void>) | undefined;
  // The live build's packages, for a failed start to name the one that stopped working.
  let livePackages: { moduleId: string; digest: string }[] = [];
  const composeModules: Parameters<typeof startServer>[2] = async (core, releaseStartup) => {
    const builtIn = optionalModules();
    // Only a release being activated loads strictly: its failure rolls the release back.
    const loaded =
      releaseStartup?.release && releaseStartup.build
        ? await loadStoredBuildPackages({
            ...core,
            digests: releaseStartup.build.packages,
            builtIn,
          })
        : deployment.mode === "sandbox"
          ? await loadSandboxPackages({ deployment, dataDir: env.dataDir, logger }).then(
              (sandbox) => ({
                ...sandbox,
                modules: [...builtIn, ...sandbox.modules],
                catalogue: undefined,
              }),
            )
          : await loadLiveBuildPackages({
              ...core,
              release,
              releaseIdentity,
              digests: releaseStartup?.build?.packages,
              builtIn,
            });
    if (deployment.mode !== "sandbox") removeLiveStaging = loaded.removeStaging;
    if (!releaseStartup?.release && deployment.mode !== "sandbox") {
      livePackages = loaded.modules.flatMap(({ definition, web }) =>
        web ? [{ moduleId: definition.id, digest: web.digest }] : [],
      );
    }
    return createModules(core, {
      deployment,
      brandLookupUrl: env.brandLookupUrl,
      slack:
        env.slackRelayUrl === null
          ? null
          : { relayUrl: env.slackRelayUrl, apiUrl: "https://slack.com/api" },
      openRouter: { url: "https://openrouter.ai/api", key: env.openRouterKey },
      broccoliAiUrl: env.broccoliAiUrl,
      ...outsideServiceUrls(deployment.mode),
      modules: loaded.modules,
      catalogue: loaded.catalogue,
      sandboxes: sandboxSlots?.sandboxes(core),
      sandboxReadouts: sandboxSlots?.readouts(core),
      release,
      releaseIdentity,
      releaseCapability: releaseStartup?.capability,
    });
  };
  if (deployment.mode === "sandbox" && deployment.checkPackages) {
    await checkModules(env, logger, composeModules).catch(async (error: unknown) => {
      return stopOnFailedSandboxStart(env.dataDir, error, logger);
    });
    // Ends even when a module leaves a timer or socket open.
    process.exit();
  }
  const server = await startServer(env, logger, composeModules, {
    release,
    slots: sandboxSlots?.slots,
    afterStop: cleanLiveStaging,
    recordFailedStart: (orm, error) =>
      recordModuleStartFailure(orm, error, { release, packages: livePackages }),
    supervisedJobs: supervisedRelease
      ? {
          liveRelease: async () => {
            if (!releaseIdentity) throw new Error("Supervised release requires a packaged image");
            const owner = await acquireJobOwner(env.databaseUrl, {
              unsupportedVersion: "ordinary",
            });
            if (!owner) {
              logger.info("Supervised release unavailable for this PostgreSQL version");
              return;
            }
            return { owner, image: { release, releaseIdentity } };
          },
        }
      : undefined,
  }).catch(async (error: unknown) => {
    await cleanLiveStaging();
    if (deployment.mode === "sandbox") return stopOnFailedSandboxStart(env.dataDir, error, logger);
    return stopOnFailedStart(error, logger);
  });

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

  async function cleanLiveStaging() {
    try {
      await removeLiveStaging?.();
    } catch {
      logger.warn("Live module package staging could not be removed");
    }
  }
}

function outsideServiceUrls(mode: ReturnType<typeof loadEnv>["deployment"]["mode"]) {
  return {
    resendApiUrl: "https://api.resend.com",
    googleRoutesUrl: "https://routes.googleapis.com",
    ecbHistoryUrl:
      mode === "sandbox"
        ? null
        : "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml",
  };
}

async function stopOnFailedSandboxStart(
  dataDir: string,
  error: unknown,
  logger: ReturnType<typeof createLogger>,
): Promise<undefined> {
  const refusal = await reportRefusedDefinition(dataDir, error, logger);
  if (!refusal) return stopOnFailedStart(error, logger);
  const message = "Start stopped; module package definition refused";
  writeTerminationReason(message, logger);
  logger.fatal(refusal, message);
  process.exitCode = 1;
}

/** Ends the process for a known package or migration refusal with a safe reason. */
function stopOnFailedStart(error: unknown, logger: ReturnType<typeof createLogger>): undefined {
  writeTerminationReason(startFailureReason(error), logger);
  if (error instanceof LiveBuildStartupError) {
    process.exitCode = 1;
    return;
  }
  if (error instanceof ModulePackageRefused) {
    const { moduleId, digest, reason } = error;
    logger.fatal({ moduleId, digest, reason }, "Start stopped; module package refused");
    process.exitCode = 1;
    return;
  }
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

/** One line safe to show an operator: a known refusal's own message, else only the SQLSTATE. */
function startFailureReason(error: unknown): string {
  const known =
    error instanceof LiveBuildStartupError ||
    error instanceof ModulePackageRefused ||
    error instanceof MigrationFailed;
  const subject = known ? error.message : "Start failed; the server log has the error";
  const sqlState = sqlStateOf(error);
  return sqlState === undefined ? subject : `${subject} (database error ${sqlState})`;
}

/** Kubernetes shows this file as the container's termination message; elsewhere it is absent. */
function writeTerminationReason(reason: string, logger: ReturnType<typeof createLogger>) {
  if (!existsSync(TERMINATION_LOG)) return;
  try {
    writeFileSync(TERMINATION_LOG, reason);
  } catch (error) {
    logger.warn({ code: (error as NodeJS.ErrnoException).code }, "Termination reason not written");
  }
}

const TERMINATION_LOG = "/dev/termination-log";

/** This package's version, which new sandboxes record as their release; `override` when given. */
function releaseVersion(entryUrl: string, override?: string): string {
  if (override !== undefined) return override;
  const manifest = readFileSync(new URL("../package.json", entryUrl), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}

/** Runs another entry of this package the way this one runs, from sources or from `dist`. */
function entryCommand(entry: string, entryUrl: string): string[] {
  const file = fileURLToPath(new URL(`./${entry}${extname(entryUrl)}`, entryUrl));
  return [process.execPath, ...process.execArgv, file];
}
