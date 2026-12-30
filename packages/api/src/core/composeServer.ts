import type { Server } from "node:http";

import compression from "compression";
import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { BeforeCommitHandler, Orm } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import type { JobHandler, JobHandlers, Jobs } from "@getbroccoli/sdk/jobs";

import { agentSecurityResolver } from "./agentAccess";
import type { DeploymentServer } from "./auth";
import { createSchema, type GraphqlApi, startGraphqlApi } from "./graphql";
import {
  type AddApprovedPeople,
  createActingAsService,
  type People,
  resolveSecurityContext,
  type SetupDemo,
} from "./instance";
import type { GraphqlRunner, Modules } from "./moduleManifest";
import { packageWebRouter } from "./modulePackageWeb";
import type { SecurityResolver } from "./security";
import { webAppRouter, type WebShell } from "./webApp";

/** What one set of modules declares, built once and replaced only whole. */
export interface Composition {
  modules: Modules;
  people: People;
  resolveSecurity: SecurityResolver;
  /** Module routes, then `coreRoutes`, GraphQL, public processes, package web and the web app. */
  router: express.Router;
  graphql: GraphqlApi;
  events: readonly EventHandlers[];
  eventsBeforeCommit: readonly BeforeCommitHandler[];
}

export interface CompositionServices {
  orm: Orm;
  logger: Logger;
  httpServer: Server;
  deployment: DeploymentServer;
  /** Core routes that must follow the module routes: live nudges and the auth handler. */
  coreRoutes: express.Router;
  webShell: WebShell | undefined;
  sandbox: boolean;
  requestStop: () => Promise<void>;
}

/** Builds one composition: the people, resolvers, routes, GraphQL and handlers `modules` declare. */
export async function composeServer(
  modules: Modules,
  services: CompositionServices,
): Promise<Composition> {
  const { orm, logger, httpServer, deployment, coreRoutes, webShell, sandbox } = services;
  const { readInvitedProfiles } = modules;
  const permissions = { directory: modules.employeeDirectory, profiles: modules.profiles };
  const people = {
    ...permissions,
    actingAs: createActingAsService({ orm, ...permissions, readInvitedProfiles, logger }),
  };
  const resolveSecurity: SecurityResolver = (headers, options) =>
    resolveSecurityContext(deployment.auth, orm, people, headers, options);
  const router = express.Router();
  const schema = createSchema(modules.manifests);
  mountModuleRouters(router, {
    modules,
    people,
    resolveSecurity,
    services,
    // Apollo starts below; the routes serve requests only after that.
    graphqlRunner: { schema, execute: (operation) => graphql.execute(operation) },
  });
  // Built before Apollo starts: a web app build without exactly one `</head>` throws with nothing started.
  const packageWeb = packageWebRouter(modules.packageWeb);
  const webApp = webShell ? webAppRouter(webShell, modules.packageWeb, sandbox) : undefined;
  router.use(coreRoutes);
  const graphql = await startGraphqlApi(
    schema,
    httpServer,
    logger,
    resolveSecurity,
    deployment.publicOrigin,
    services.requestStop,
    deployment.trustedPublicOrigin,
  );
  mountServedRoutes(router, { graphql, modules, packageWeb, webApp, services });
  return {
    modules,
    people,
    resolveSecurity,
    router,
    graphql,
    events: modules.manifests.flatMap((manifest) => (manifest.events ? [manifest.events] : [])),
    eventsBeforeCommit: modules.manifests.flatMap((manifest) =>
      manifest.eventsBeforeCommit ? [manifest.eventsBeforeCommit] : [],
    ),
  };
}

/**
 * Module routers mount before Apollo starts, so a module router that throws leaves nothing started;
 * they stay before `coreRoutes`, whose auth handler they may guard.
 */
function mountModuleRouters(
  router: express.Router,
  {
    modules,
    people,
    resolveSecurity,
    services,
    graphqlRunner,
  }: {
    modules: Modules;
    people: People;
    resolveSecurity: SecurityResolver;
    services: CompositionServices;
    graphqlRunner: GraphqlRunner;
  },
) {
  const { deployment, orm } = services;
  const resolveAgentSecurity = agentSecurityResolver(
    deployment.auth,
    orm,
    people,
    modules.agentAccess,
  );
  for (const manifest of modules.manifests) {
    if (manifest.router) {
      router.use(
        "/api",
        manifest.router(
          resolveSecurity,
          deployment.publicOrigin,
          resolveAgentSecurity,
          services.requestStop,
          graphqlRunner,
        ),
      );
    }
  }
}

/** GraphQL, then the routes that follow it, ending with the web app. */
function mountServedRoutes(
  router: express.Router,
  {
    graphql,
    modules,
    packageWeb,
    webApp,
    services,
  }: {
    graphql: GraphqlApi;
    modules: Modules;
    packageWeb: express.RequestHandler;
    webApp: express.RequestHandler | undefined;
    services: CompositionServices;
  },
) {
  const { logger } = services;
  router.use(graphql.router);
  // Before the web app, so a public link gets its frame policy with the page.
  router.use(modules.publicProcesses);
  // Only what follows: API answers can hold secrets, and the live stream must not wait in a buffer.
  router.use(compression());
  // Before the web app, so a missing module file is a 404, never the app's page.
  router.use(packageWeb);
  for (const { moduleId, web } of modules.packageWeb) {
    logger.debug({ moduleId, digest: web.digest }, "Module package web served");
  }
  if (webApp) router.use(webApp);
}

/** Hands each request to the composition current when it arrived. */
export function currentRouter(current: () => { router: express.Router }): express.RequestHandler {
  return (request, response, next) => current().router(request, response, next);
}

/** The first composition's jobs; each attempt runs the current composition's handler. */
export function currentJobs(
  manifests: () => readonly { name: string; jobs?: JobHandlers }[],
): { name: string; jobs: JobHandlers }[] {
  return manifests().flatMap(({ name, jobs }) =>
    jobs ? [{ name, jobs: handlersRunningCurrent(manifests, jobs) }] : [],
  );
}

/**
 * The setup and sandbox services the deployment servers call, each reading the current composition;
 * `modules` decides whether the build serves sandbox people at all.
 */
export function currentModuleServices(modules: Modules, current: () => Composition) {
  const demo: SetupDemo = {
    prepareStart: () => current().modules.setupDemo.prepareStart(),
    clearWorkspace: (ctx, tx) => current().modules.setupDemo.clearWorkspace(ctx, tx),
  };
  const addApprovedPeople: AddApprovedPeople = (ctx, tx, finish) =>
    current().modules.addApprovedPeople(ctx, tx, finish);
  const sandboxPeople: Modules["sandboxPeople"] = modules.sandboxPeople
    ? async (query) => {
        const people = current().modules.sandboxPeople;
        if (!people) throw new Error("The current composition serves no sandbox people.");
        return people(query);
      }
    : undefined;
  const sandboxAppMenu: Modules["sandboxAppMenu"] = modules.sandboxAppMenu
    ? () => {
        const menu = current().modules.sandboxAppMenu;
        if (!menu) throw new Error("The current composition serves no sandbox menu.");
        return menu();
      }
    : undefined;
  return { demo, addApprovedPeople, sandboxPeople, sandboxAppMenu };
}

/** The same handlers, limits and schedules, each attempt reading the current handler once. */
function handlersRunningCurrent(
  manifests: () => readonly { jobs?: JobHandlers }[],
  jobs: JobHandlers,
): JobHandlers {
  return Object.fromEntries(
    Object.entries(jobs).map(([jobName, handler]) => [
      jobName,
      {
        ...handler,
        run: async (payload: never) => jobOf(manifests(), jobName).run(payload),
        onFailed: async (payload: never) => jobOf(manifests(), jobName).onFailed(payload),
      },
    ]),
  );
}

/** The handler of `jobName` in `manifests`, whose job names are unique across modules. */
function jobOf(manifests: readonly { jobs?: JobHandlers }[], jobName: string): JobHandler<never> {
  for (const { jobs } of manifests) {
    const handler = jobs?.[jobName as keyof Jobs];
    // The job name alone types the handler here; the caller's own manifest names the payload.
    if (handler) return handler as JobHandler<never>;
  }
  throw new Error(`No handler for job ${jobName}.`);
}
