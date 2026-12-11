import type { Server } from "node:http";

import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { BeforeCommitHandler, Orm } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import type { JobHandler, JobHandlers, Jobs } from "@getbroccoli/sdk/jobs";

import { agentSecurityResolver } from "./agentAccess";
import type { DeploymentServer } from "./auth";
import { type GraphqlApi, startGraphqlApi } from "./graphql";
import {
  type AddApprovedPeople,
  createActingAsService,
  type People,
  resolveSecurityContext,
  type SetupDemo,
} from "./instance";
import type { Modules } from "./moduleManifest";
import { packageWebRouter } from "./modulePackageWeb";
import type { ReviewPeoplePage, ReviewPeopleQuery } from "./sandboxes";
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
  requestReleaseStop: () => Promise<void>;
}

/** Builds one composition: the people, resolvers, routes, GraphQL and handlers `modules` declare. */
export async function composeServer(
  modules: Modules,
  services: CompositionServices,
): Promise<Composition> {
  const { orm, logger, httpServer, deployment, coreRoutes, webShell, sandbox } = services;
  const permissions = { directory: modules.employeeDirectory, profiles: modules.profiles };
  const people = {
    ...permissions,
    actingAs: createActingAsService({ orm, ...permissions, logger }),
  };
  const resolveSecurity: SecurityResolver = (headers) =>
    resolveSecurityContext(deployment.auth, orm, people, headers);
  const router = express.Router();
  mountModuleRouters(router, { modules, deployment, orm, people, resolveSecurity, services });
  router.use(coreRoutes);
  const graphql = await startGraphqlApi(
    modules.manifests,
    httpServer,
    logger,
    resolveSecurity,
    deployment.publicOrigin,
    services.requestReleaseStop,
    deployment.trustedPublicOrigin,
  );
  mountServedRoutes(router, { graphql, modules, webShell, sandbox, logger });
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
    deployment,
    orm,
    people,
    resolveSecurity,
    services,
  }: {
    modules: Modules;
    deployment: DeploymentServer;
    orm: Orm;
    people: People;
    resolveSecurity: SecurityResolver;
    services: CompositionServices;
  },
) {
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
          services.requestReleaseStop,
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
    webShell,
    sandbox,
    logger,
  }: {
    graphql: GraphqlApi;
    modules: Modules;
    webShell: WebShell | undefined;
    sandbox: boolean;
    logger: Logger;
  },
) {
  router.use(graphql.router);
  // Before the web app, so a public link gets its frame policy with the page.
  router.use(modules.publicProcesses);
  // Before the web app, so a missing module file is a 404, never the app's page.
  router.use(packageWebRouter(modules.packageWeb));
  for (const { moduleId, web } of modules.packageWeb) {
    logger.debug({ moduleId, digest: web.digest }, "Module package web served");
  }
  if (webShell) router.use(webAppRouter(webShell, modules.packageWeb, sandbox));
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

/** What the deployment servers, built once before the first composition, read from the current one. */
export interface ModuleServices {
  demo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  sandboxPeople?: (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage>;
}

/**
 * The setup and sandbox services the deployment servers call, each reading the current composition;
 * `modules` decides whether the build serves sandbox people at all.
 */
export function currentModuleServices(
  modules: Modules,
  current: () => Composition,
): ModuleServices {
  return {
    demo: {
      prepareStart: () => current().modules.setupDemo.prepareStart(),
      deleteAllEmployees: (ctx, tx) => current().modules.setupDemo.deleteAllEmployees(ctx, tx),
    },
    addApprovedPeople: (ctx, tx, finish) => current().modules.addApprovedPeople(ctx, tx, finish),
    ...(modules.sandboxPeople ? { sandboxPeople: sandboxPeopleOf(current) } : {}),
  };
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

/** The current composition's people list; only a build whose first composition has one serves it. */
function sandboxPeopleOf(
  current: () => Composition,
): (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage> {
  return async (query) => {
    const people = current().modules.sandboxPeople;
    if (!people) throw new Error("The current composition serves no sandbox people.");
    return people(query);
  };
}
