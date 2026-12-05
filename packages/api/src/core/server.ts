import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

import express from "express";
import type { Logger } from "@broccoli/sdk";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import {
  agentAccessPlugins,
  agentDiscoveryRouter,
  agentSecurityResolver,
  type AgentSecurityResolver,
  createAgentConnectionService,
  createLiveNudges,
  type LiveNudges,
  MCP_PATH,
} from "./agentAccess";
import { authHandler, type DeploymentServer } from "./auth";
import { CustomFieldDefinitionsRefused } from "./customFields";
import {
  connectDatabase,
  createBeforeCommitBus,
  type Database,
  MigrationFailed,
  type MigrationOptions,
  type ModuleJournal,
  transactor,
} from "./db";
import type { Env } from "./env";
import { createEventBus } from "./events";
import { type GraphqlApi, startGraphqlApi } from "./graphql";
import { healthRouter, refuseUntilStarted } from "./health";
import { createJobRunner } from "./jobs";
import {
  actingAsPlugin,
  createActingAsService,
  refuseBearerAuth,
  resolveSecurityContext,
  selfHostedServer,
} from "./instance";
import { managedServer } from "./managedSignIn";
import type { BuiltInModuleManifest, ModulePackageWeb, Modules } from "./moduleManifest";
import { packageWebRouter } from "./modulePackageWeb";
import { Readiness } from "./readiness";
import { sandboxServer } from "./sandboxes";
import { readWebShell, webAppRouter } from "./webApp";
import { createSecretBox, ensureSecret } from "./secrets";
import type { SecurityResolver } from "./security";

/** How long to wait before retrying a start that could not reach the database, e.g. while Postgres boots. */
const MIGRATION_RETRY_MS = 1_000;

export type ServerEnv = Pick<Env, "databaseUrl" | "port" | "webDir" | "deployment" | "dataDir">;

/** What a composition adds beside the modules; tests and live's slots use it. */
export interface StartOptions {
  /** Now, for checks such as a sandbox ticket's expiry; tests pass their own. */
  clock?: () => Date;
  /** Live's sandbox slots: their jobs, and the servers that start after listening and stop with it. */
  slots?: (dependencies: ModuleDependencies) => SlotServers;
}

export interface SlotServers {
  jobs: JobHandlers;
  listen(): Promise<{ close(): Promise<void> }>;
}

export interface RunningServer {
  url: string;
  /** Stops accepting requests, the jobs and the database; safe to call more than once. */
  stop(): Promise<void>;
}

/**
 * Applies and checks the migrations, then listens; it waits while the database is unreachable or
 * another instance migrates, and rejects with `MigrationFailed` for a failing or incomplete journal.
 * Once listening it loads custom fields and starts the jobs; `/readyz` reports ready after them.
 * `createModules` may load module packages first; if it throws, nothing listens.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per part it starts, in order.
export async function startServer(
  env: ServerEnv,
  logger: Logger,
  createModules: (dependencies: ModuleDependencies) => Modules | Promise<Modules>,
  { clock = () => new Date(), slots }: StartOptions = {},
): Promise<RunningServer> {
  // Read first: a web app folder without `index.html` fails startup before anything opens.
  const webShell = env.webDir ? readWebShell(env.webDir) : undefined;
  const authSecret = await ensureSecret(env.dataDir, "auth-secret");
  // A sandbox's encryption key is its sandbox key, which also signs its sign-in tickets.
  const encryptionKey = await ensureSecret(env.dataDir, "encryption-key");
  const secretBox = createSecretBox(encryptionKey);
  const database = connectDatabase(env.databaseUrl, logger);
  const eventBus = createEventBus(logger);
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(database.orm, eventBus, beforeCommit);
  const jobRunner = createJobRunner(env.databaseUrl, logger);
  const readiness = new Readiness(() => database.checkConnection());
  const app = express();
  app.disable("x-powered-by");
  const httpServer = createServer(app);
  let modules: readonly BuiltInModuleManifest[];
  let loadCustomFields: () => Promise<void>;
  let publicProcesses: express.RequestHandler;
  let packageWeb: readonly ModulePackageWeb[];
  let deployment: DeploymentServer;
  let resolveSecurity: SecurityResolver;
  let resolveAgentSecurity: AgentSecurityResolver;
  const moduleDependencies: ModuleDependencies = {
    dataDir: env.dataDir,
    orm: database.orm,
    transact,
    logger,
    secretBox,
    jobs: jobRunner.queue,
  };
  const agentConnections = createAgentConnectionService({ orm: database.orm, transact, logger });
  let graphql: GraphqlApi;
  let live: LiveNudges;
  let slotServers: SlotServers | undefined;
  try {
    const {
      manifests,
      setupDemo,
      addApprovedPeople,
      employeeDirectory,
      profiles,
      passwordResetEmail,
      migrations,
      loadCustomFields: loadFields,
      publicProcesses: publicRoutes,
      packageWeb: loadedPackageWeb,
    } = await createModules(moduleDependencies);
    slotServers = slots?.(moduleDependencies);
    await migrateBeforeServing(database, migrations, logger, {
      checkLineage: env.deployment.mode === "sandbox",
    });
    modules = manifests;
    loadCustomFields = loadFields;
    publicProcesses = publicRoutes;
    packageWeb = loadedPackageWeb;
    const permissions = { directory: employeeDirectory, profiles };
    const people = {
      ...permissions,
      actingAs: createActingAsService({ orm: database.orm, ...permissions, logger }),
    };
    const plugins = [
      // First, so its refusal while acting comes before any other plugin's checks.
      actingAsPlugin(database.orm, people),
      ...modules.flatMap((module) => (module.authPlugin ? [module.authPlugin] : [])),
      ...agentAccessPlugins(agentConnections),
    ];
    const services = { orm: database.orm, transact, secret: authSecret, logger, plugins };
    switch (env.deployment.mode) {
      case "managed":
        deployment = managedServer({
          ...services,
          deployment: env.deployment,
          readiness,
          secretBox,
          passwordResetEmail,
        });
        break;
      case "self_hosted":
        deployment = selfHostedServer({
          ...services,
          publicUrl: env.deployment.publicUrl,
          demo: setupDemo,
          addApprovedPeople,
          passwordResetEmail,
        });
        break;
      case "sandbox":
        deployment = sandboxServer({
          ...services,
          deployment: env.deployment,
          sandboxKey: encryptionKey,
          clock,
        });
        break;
    }
    const auth = deployment.auth;
    resolveSecurity = (headers) => resolveSecurityContext(auth, database.orm, people, headers);
    live = createLiveNudges(resolveSecurity);
    eventBus.subscribe(live.events);
    resolveAgentSecurity = agentSecurityResolver(auth, database.orm, permissions, agentConnections);
    graphql = await startGraphqlApi(
      modules,
      httpServer,
      logger,
      resolveSecurity,
      deployment.publicOrigin,
    );
  } catch (error) {
    await database.close();
    throw error;
  }
  try {
    app.use(healthRouter(readiness, deployment.initStatus));
    app.use([MCP_PATH, "/api/graphql", "/api/public-processes"], refuseUntilStarted(readiness));
    app.use("/api/auth", refuseBearerAuth);
    app.use(deployment.router);
    app.use(agentDiscoveryRouter(deployment.auth, deployment.publicOrigin));
    // Before the auth handler, so a module's router can guard its own sign-in endpoints.
    for (const module of modules) {
      if (module.events) {
        eventBus.subscribe(module.events);
      }
      if (module.eventsBeforeCommit) {
        beforeCommit.subscribe(module.eventsBeforeCommit);
      }
      if (module.router) {
        app.use(
          "/api",
          module.router(resolveSecurity, deployment.publicOrigin, resolveAgentSecurity),
        );
      }
    }
    app.use("/api", live.router);
    app.all("/api/auth/{*path}", authHandler(deployment.auth));
    app.use(graphql.router);
    // Before the web app, so a public link gets its frame policy with the page.
    app.use(publicProcesses);
    // Before the web app, so a missing module file is a 404, never the app's page.
    app.use(packageWebRouter(packageWeb));
    for (const { moduleId, web } of packageWeb) {
      logger.debug({ moduleId, digest: web.digest }, "Module package web served");
    }
    if (webShell) {
      app.use(webAppRouter(webShell, packageWeb));
    }
    // A sandbox is reached only through its runner, which connects on loopback.
    await listen(httpServer, env.port, env.deployment.mode === "sandbox" ? "127.0.0.1" : undefined);
  } catch (error) {
    await closeAfterFailedStart(graphql, database);
    throw error;
  }
  let slotListeners: { close(): Promise<void> } | undefined;
  try {
    slotListeners = await slotServers?.listen();
  } catch (error) {
    await closeAfterFailedStart(graphql, database);
    throw error;
  }

  const stopped = new AbortController();
  const jobHandlers = [
    ...modules.flatMap((module) => (module.jobs ? [module.jobs] : [])),
    ...(slotServers ? [slotServers.jobs] : []),
  ];
  const finishing = finishStart(readiness, logger, stopped.signal, async () => {
    await loadCustomFields();
    await jobRunner.start(jobHandlers);
  });
  let stopping: Promise<void> | undefined;

  return {
    url: `http://localhost:${(httpServer.address() as AddressInfo).port}`,
    stop: () => {
      stopping ??= (async () => {
        stopped.abort();
        await slotListeners?.close();
        live.close();
        // Drains in-flight requests, then closes the HTTP server.
        await graphql.stop();
        await jobRunner.stop();
        await database.close();
        await finishing;
      })();
      return stopping;
    },
  };
}

/** Stops what startup opened; the pool closes even when Apollo fails to stop. */
async function closeAfterFailedStart(graphql: GraphqlApi, database: Database): Promise<void> {
  try {
    await graphql.stop();
  } finally {
    await database.close();
  }
}

/** Waits for the database and the migration lock; only a failing or incomplete journal stops start. */
async function migrateBeforeServing(
  database: Database,
  journals: readonly ModuleJournal[],
  logger: Logger,
  options: MigrationOptions,
): Promise<void> {
  const moduleIds = journals.map(({ moduleId }) => moduleId);
  logger.info({ moduleIds }, "Migrating the database before serving");
  for (;;) {
    try {
      await database.migrate(journals, options);
      logger.info("Database migrations applied");
      return;
    } catch (error) {
      if (error instanceof MigrationFailed) {
        throw error;
      }
      logger.warn(
        { code: errorCode(error) },
        "Migrations could not connect or take their lock; retrying",
      );
    }
    await delay(MIGRATION_RETRY_MS);
  }
}

/** A connection error's code, such as `ECONNREFUSED` or a SQLSTATE; never its message, which can name the host. */
function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/**
 * Loads custom fields and starts the jobs, which need the migrated database, retrying until they
 * succeed; ready after both. Custom fields that would lose data stop the start for good: retrying cannot help.
 */
async function finishStart(
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  steps: () => Promise<void>,
): Promise<void> {
  while (!stopped.aborted) {
    try {
      await steps();
      readiness.markStarted();
      return;
    } catch (error) {
      if (stopped.aborted) {
        return;
      }
      readiness.markFailed();
      if (error instanceof CustomFieldDefinitionsRefused) {
        const { moduleId, fieldId } = error;
        logger.error(
          { err: error, moduleId, fieldId },
          "Custom fields refused; not ready, not retrying",
        );
        return;
      }
      logger.error({ err: error }, "Start failed; not ready, retrying");
    }
    await delay(MIGRATION_RETRY_MS, undefined, { signal: stopped }).catch(() => {});
  }
}

function listen(server: Server, port: number, host?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
