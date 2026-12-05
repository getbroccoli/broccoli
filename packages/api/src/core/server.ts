import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import express from "express";
import type { Logger } from "@broccoli/sdk";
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
  type MigrationJournal,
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
import type { BuiltInModuleManifest, Modules } from "./moduleManifest";
import { Readiness } from "./readiness";
import { createSecretBox, ensureSecret } from "./secrets";
import type { SecurityResolver } from "./security";

/** How long to wait before retrying failed migrations, e.g. while Postgres boots. */
const MIGRATION_RETRY_MS = 1_000;

export type ServerEnv = Pick<Env, "databaseUrl" | "port" | "webDir" | "deployment" | "dataDir">;

export interface RunningServer {
  url: string;
  /**
   * Stops accepting requests and closes the database, aborting a migration that is
   * still running; safe to call more than once.
   */
  stop(): Promise<void>;
}

/**
 * Starts listening at once and migrates the database in the background, retrying
 * until it succeeds; `/readyz` reports ready when the migrations have succeeded.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per part it starts, in order.
export async function startServer(
  env: ServerEnv,
  logger: Logger,
  createModules: (dependencies: ModuleDependencies) => Modules,
): Promise<RunningServer> {
  // Built first: a web app folder without `index.html` fails startup before anything opens.
  const webApp = env.webDir ? webAppRouter(env.webDir) : undefined;
  const authSecret = await ensureSecret(env.dataDir, "auth-secret");
  const secretBox = createSecretBox(await ensureSecret(env.dataDir, "encryption-key"));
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
  let journals: readonly MigrationJournal[];
  let loadCustomFields: () => Promise<void>;
  let publicProcesses: express.RequestHandler;
  let deployment: DeploymentServer;
  let resolveSecurity: SecurityResolver;
  let resolveAgentSecurity: AgentSecurityResolver;
  const agentConnections = createAgentConnectionService({ orm: database.orm, transact, logger });
  let graphql: GraphqlApi;
  let live: LiveNudges;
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
    } = createModules({
      dataDir: env.dataDir,
      orm: database.orm,
      transact,
      logger,
      secretBox,
      jobs: jobRunner.queue,
    });
    modules = manifests;
    journals = migrations;
    loadCustomFields = loadFields;
    publicProcesses = publicRoutes;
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
    deployment =
      env.deployment.mode === "managed"
        ? managedServer({
            ...services,
            deployment: env.deployment,
            readiness,
            secretBox,
            passwordResetEmail,
          })
        : selfHostedServer({
            ...services,
            publicUrl: env.deployment.publicUrl,
            demo: setupDemo,
            addApprovedPeople,
            passwordResetEmail,
          });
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
    if (webApp) {
      app.use(webApp);
    }
    await listen(httpServer, env.port);
  } catch (error) {
    await closeAfterFailedStart(graphql, database);
    throw error;
  }

  const stopped = new AbortController();
  const jobHandlers = modules.flatMap((module) => (module.jobs ? [module.jobs] : []));
  const migration = migrate(database, journals, readiness, logger, stopped.signal, async () => {
    await loadCustomFields();
    await jobRunner.start(jobHandlers);
  });
  let stopping: Promise<void> | undefined;

  return {
    url: `http://localhost:${(httpServer.address() as AddressInfo).port}`,
    stop: () => {
      stopping ??= (async () => {
        stopped.abort();
        live.close();
        // Drains in-flight requests, then closes the HTTP server.
        await graphql.stop();
        await jobRunner.stop();
        await database.close();
        await migration;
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

/**
 * Migrates, then loads custom fields and starts the jobs, which need the migrated database; ready
 * after all of them. Custom fields that would lose data stop the start for good: retrying cannot help.
 */
async function migrate(
  database: Database,
  journals: readonly MigrationJournal[],
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  finishStart: () => Promise<void>,
): Promise<void> {
  while (!stopped.aborted) {
    try {
      await database.migrate(journals);
      await finishStart();
      readiness.markMigrated();
      logger.info("Database migrations applied");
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

/** Serves the built web app; other GET paths outside `/api` get `index.html` so router links load. */
function webAppRouter(webDir: string): express.Router {
  // `resolve` lets the folder be relative and sit inside hidden parent folders.
  const root = resolve(webDir);
  // Read once, so a page link costs no file system access.
  const indexHtml = readFileSync(join(root, "index.html"), "utf8");
  const router = express.Router().use(express.static(root));
  // API paths never get the web app, so an unknown one answers 404.
  router.use("/api", (_request, _response, next) => next("router"));
  return router.get("/{*path}", (_request, response) => {
    response.type("html").send(indexHtml);
  });
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
