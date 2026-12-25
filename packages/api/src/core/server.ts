import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { agentAccessPlugins, agentDiscoveryRouter, MCP_PATH } from "./agentAccess";
import { authHandler, type DeploymentServer } from "./auth";
import {
  composeServer,
  type Composition,
  currentJobs,
  currentModuleServices,
  currentRouter,
} from "./composeServer";
import { connectDatabase, createBeforeCommitBus, migrateBeforeServing, transactor } from "./db";
import type { Env } from "./env";
import { createEventBus } from "./events";
import { finishStart } from "./finishStart";
import { healthRouter, refuseUntilStarted } from "./health";
import { actingAsPlugin, refuseBearerAuth, selfHostedServer } from "./instance";
import {
  acquireJobOwner,
  createJobRunner,
  createSupervisedJobRunner,
  JOB_RUNNER_CONNECTIONS,
} from "./jobs";
import { createLiveNudges, type LiveNudges } from "./live";
import { managedServer } from "./managedSignIn";
import type { Modules } from "./moduleManifest";
import { Readiness } from "./readiness";
import {
  markUpdateServed,
  recordReleaseStep,
  SANDBOX_ROLE_CONNECTION_LIMIT,
  sandboxServer,
} from "./sandboxes";
import { createSecretBox, ensureSecret } from "./secrets";
import {
  closeServerResources,
  jobHandlersOf,
  listen,
  listenOwnedSlots,
  mountReviewRouter,
  prepareSupervisedRelease,
  type RunningServer,
  type SlotServers,
  type StartOptions,
  stopFailedStart,
  stopOnWriterLoss,
  stopStartupResources,
  type SupervisedReleaseStartup,
} from "./serverLifecycle";
import { readWebShell } from "./webApp";

export type { RunningServer, SlotServers, StartOptions } from "./serverLifecycle";

export type ServerEnv = Pick<Env, "databaseUrl" | "port" | "webDir" | "deployment" | "dataDir">;

/**
 * Applies and checks the migrations, then listens; it waits while the database is unreachable or
 * another instance migrates, and rejects with `MigrationFailed` for a failing or incomplete journal.
 * Ordinary startup listens before custom fields and jobs start, and stays unready until they finish.
 * Supervised startup waits for job admission and the slots before opening HTTP.
 * `createModules` may load module packages first; if it throws, nothing listens.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per part it starts, in order.
export async function startServer(
  env: ServerEnv,
  logger: Logger,
  createModules: (
    dependencies: ModuleDependencies,
    releaseStartup?: SupervisedReleaseStartup,
  ) => Modules | Promise<Modules>,
  {
    clock = () => new Date(),
    slots,
    supervisedJobs,
    afterStop,
    recordFailedStart,
    release = "1.0",
  }: StartOptions = {},
): Promise<RunningServer> {
  if (supervisedJobs && env.deployment.mode === "sandbox") {
    throw new Error("Supervised jobs require live, not a sandbox.");
  }
  // Read first: a web app folder without `index.html` fails startup before anything opens.
  const webShell = env.webDir ? readWebShell(env.webDir) : undefined;
  const authSecret = await ensureSecret(env.dataDir, "auth-secret");
  // A sandbox's encryption key is its sandbox key, which also signs its sign-in tickets.
  const encryptionKey = await ensureSecret(env.dataDir, "encryption-key");
  const secretBox = createSecretBox(encryptionKey);
  const liveRelease = supervisedJobs?.liveRelease;
  const supervisedRelease = await liveRelease?.();
  const imageRelease = supervisedRelease?.image.release ?? release;
  const owner = liveRelease
    ? supervisedRelease?.owner
    : supervisedJobs && (await acquireJobOwner(env.databaseUrl));
  const supervised = owner && (await createSupervisedJobRunner(owner, logger));
  // A sandbox's role allows few connections: its job runner's and a migration's come first.
  const database = connectDatabase(
    env.databaseUrl,
    logger,
    env.deployment.mode === "sandbox"
      ? { maxConnections: SANDBOX_ROLE_CONNECTION_LIMIT - JOB_RUNNER_CONNECTIONS - 1 }
      : {},
  );
  let composition: Composition | undefined;
  const current = () => {
    if (!composition) throw new Error("The composition is not built yet.");
    return composition;
  };
  const eventBus = createEventBus(logger, () => composition?.events ?? []);
  const beforeCommit = createBeforeCommitBus(() => composition?.eventsBeforeCommit ?? []);
  const transact = transactor(database.orm, eventBus, beforeCommit);
  const jobRunner = supervised ?? createJobRunner(env.databaseUrl, logger);
  const readiness = new Readiness(async () => {
    supervised?.requireHealthy();
    await database.checkConnection();
    supervised?.requireHealthy();
  });
  const app = express();
  app.disable("x-powered-by");
  // Only an operator who names the proxies makes a forwarded address or protocol count.
  if (env.deployment.mode === "self_hosted" && env.deployment.trustedProxy) {
    app.set("trust proxy", env.deployment.trustedProxy);
  }
  const httpServer = createServer(app);
  const moduleDependencies: ModuleDependencies = {
    dataDir: env.dataDir,
    orm: database.orm,
    transact,
    logger,
    secretBox,
    jobs: jobRunner.queue,
  };
  let deployment: DeploymentServer;
  let live: LiveNudges;
  let slotServers: SlotServers | undefined;
  let releaseStartup: SupervisedReleaseStartup | undefined;
  try {
    if (supervisedRelease) {
      const options = { ...env, encryptionKey, logger, eventBus, beforeCommit };
      releaseStartup = await prepareSupervisedRelease(supervisedRelease, options);
    }
    const modules = await createModules(moduleDependencies, releaseStartup);
    slotServers = slots?.(moduleDependencies);
    if (slotServers) eventBus.subscribe(slotServers.events);
    const mode = env.deployment.mode;
    const releaseStep = migrateBeforeServing(database, modules.migrations, logger, {
      strictModuleJournals: mode === "sandbox" ? undefined : modules.packageWeb,
      signal: supervised?.lost,
    });
    // A sandbox tells its runner what the step applied; live and self-hosted write nothing.
    await (mode === "sandbox"
      ? recordReleaseStep(env.dataDir, releaseStep, logger, modules.appMenuWarnings)
      : releaseStep);
    const { demo, addApprovedPeople, sandboxPeople, sandboxAppMenu } = currentModuleServices(
      modules,
      current,
    );
    const plugins = [
      // First, so its refusal while acting comes before any other plugin's checks.
      actingAsPlugin(database.orm, () => current().people),
      ...modules.manifests.flatMap((module) => (module.authPlugin ? [module.authPlugin] : [])),
      ...agentAccessPlugins(modules.agentAccess.connections),
    ];
    const services = { orm: database.orm, transact, secret: authSecret, logger, plugins };
    switch (mode) {
      case "managed":
        deployment = managedServer({
          ...services,
          deployment: env.deployment,
          readiness,
          secretBox,
          passwordResetEmail: modules.passwordResetEmail,
        });
        break;
      case "self_hosted":
        deployment = selfHostedServer({
          ...services,
          publicUrl: env.deployment.publicUrl,
          demo,
          addApprovedPeople,
          passwordResetEmail: modules.passwordResetEmail,
        });
        break;
      case "sandbox":
        deployment = sandboxServer({
          ...services,
          deployment: env.deployment,
          sandboxKey: encryptionKey,
          findSampleUserId: modules.findSandboxSampleUserId,
          sandboxPeople,
          sandboxAppMenu,
          clock,
        });
        break;
    }
    live = createLiveNudges(
      (headers, options) => current().resolveSecurity(headers, options),
      () => current().modules.recordTypes,
      logger,
    );
    eventBus.subscribe(live.events);
    eventBus.listen(live.dispatches);
    // Core routes the composition mounts after the module routers.
    const coreRoutes = express
      .Router()
      .use("/api", live.router)
      .all("/api/auth/{*path}", authHandler(deployment.auth));
    composition = await composeServer(modules, {
      orm: database.orm,
      logger,
      httpServer,
      deployment,
      coreRoutes,
      webShell,
      sandbox: mode === "sandbox",
      requestStop: stop,
    });
  } catch (error) {
    await recordFailedStart?.(database.orm, error).catch(() => {
      logger.error({ reason: "FAILED_START_NOT_RECORDED" }, "Startup failure not recorded");
    });
    const stopStartup = () => stopStartupResources(database, jobRunner, owner);
    return stopFailedStart(error, releaseStartup, stopStartup);
  }
  const jobHandlers = () =>
    jobHandlersOf(
      currentJobs(() => current().modules.manifests),
      slotServers,
    );
  let slotListeners: { close(): Promise<void> } | undefined;
  const stopServing = async () => {
    try {
      await slotListeners?.close();
    } finally {
      live.close();
      await closeServerResources(current().graphql, database, jobRunner, owner);
    }
  };
  const stopped = new AbortController();
  let finishing = Promise.resolve();
  try {
    app.use(healthRouter(readiness, deployment.initStatus));
    const afterStart = [MCP_PATH, "/api/agent-files", "/api/graphql", "/api/public-processes"];
    app.use(afterStart, refuseUntilStarted(readiness));
    app.use("/api/auth", refuseBearerAuth);
    app.use(deployment.router);
    mountReviewRouter(app, slotServers, {
      resolveSecurity: (headers) => current().resolveSecurity(headers),
      deployment,
      webShell,
    });
    app.use(agentDiscoveryRouter(deployment.auth, deployment.publicOrigin));
    app.use(currentRouter(current));
    if (supervised) {
      await current().modules.loadDeclarations(supervised.lost);
      await supervised.start(jobHandlers(), releaseStartup?.release ?? supervisedJobs?.release);
      if (slotServers) {
        const slots = slotServers;
        slotListeners = await listenOwnedSlots(
          (signal) => slots.listen(signal),
          supervised.lost,
          logger,
        );
      }
      supervised.lost.throwIfAborted();
    }
    // A sandbox is reached only through its runner, which connects on loopback.
    await listen(httpServer, env.port, env.deployment.mode === "sandbox" ? "127.0.0.1" : undefined);
    supervised?.lost.throwIfAborted();
    if (supervised && env.deployment.mode !== "sandbox") {
      await markUpdateServed({ transact, release: imageRelease, logger });
      supervised.lost.throwIfAborted();
    }
    if (!supervised) {
      slotListeners = await slotServers?.listen();
      const handlers = jobHandlers();
      finishing = finishStart(
        readiness,
        logger,
        stopped.signal,
        async () => {
          await current().modules.loadDeclarations(stopped.signal);
          stopped.signal.throwIfAborted();
          await jobRunner.start(handlers);
        },
        env.deployment.mode === "sandbox"
          ? undefined
          : () => markUpdateServed({ transact, release: imageRelease, logger }),
      );
    }
  } catch (error) {
    return stopFailedStart(error, releaseStartup, stopServing);
  }

  let stopping: Promise<void> | undefined;
  let retention: Promise<void> | undefined;
  function stop() {
    stopping ??= (async () => {
      stopped.abort();
      try {
        await retention;
        await stopServing();
        await finishing;
      } finally {
        await afterStop?.();
      }
    })();
    return stopping;
  }
  if (supervised) {
    readiness.markStarted();
    stopOnWriterLoss(supervised.lost, stopped.signal, stop, readiness, logger);
    retention = releaseStartup?.retainBackups?.(stopped.signal);
  }
  return { url: `http://localhost:${(httpServer.address() as AddressInfo).port}`, stop };
}
