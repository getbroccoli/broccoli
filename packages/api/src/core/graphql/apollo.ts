import { readFileSync } from "node:fs";
import type { Server, ServerResponse } from "node:http";

import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { makeExecutableSchema } from "@graphql-tools/schema";
import express from "express";
import { GraphQLError } from "graphql";
import type { Logger } from "@getbroccoli/sdk";
import { GraphqlContext, readSdl, type Resolvers } from "@getbroccoli/sdk/graphql";

import { fromTab, TAB_HEADER, tabOf } from "../events";
import type { SecurityResolver } from "../security";
import { depthLimit } from "./depthLimit";
import { errorLoggingPlugin } from "./errorLogging";
import { formatError } from "./errors";
import { requireSessionOutsidePublicFields } from "./publicFields";
import { DateScalar, DateTimeScalar, JsonScalar } from "./scalars";
import { singleMutationField } from "./singleMutationField";

/** Deepest field nesting a request may use. */
export const MAX_DEPTH = 10;
/** Largest document the parser accepts; also bounds wide queries such as alias floods. */
export const MAX_TOKENS = 2000;

/** The origin browsers reach this instance at, for the request they sent. */
export type PublicOrigin = (request: express.Request) => Promise<string>;

/** Scalars and types that every module may use. */
const CORE_TYPE_DEFS = readSdl(import.meta.url, "./schema.graphql", readFileSync);
const CORE_RESOLVERS = { Date: DateScalar, DateTime: DateTimeScalar, JSON: JsonScalar };

export interface GraphqlApi {
  /** Serves `POST /api/graphql`. */
  router: express.Router;
  /** Drains in-flight requests and closes the HTTP server. */
  stop(): Promise<void>;
}

/** A release, or a module switch, whose change the next start takes. */
type StopRequest = { buildId: string; releaseId: string } | { moduleId: string };

const stopRequest = Symbol("stopRequest");
type HttpGraphqlContext = GraphqlContext & {
  [stopRequest]?: (request: StopRequest) => void;
};

/** Requests graceful stop after the HTTP response for a newly committed release or module switch. */
export function stopAfterResponse(context: GraphqlContext, request: StopRequest) {
  (context as HttpGraphqlContext)[stopRequest]?.(request);
}

/** Builds the schema from the modules' SDL and resolvers and starts Apollo Server. */
export async function startGraphqlApi(
  manifests: readonly { name: string; typeDefs?: string; resolvers?: Resolvers }[],
  httpServer: Server,
  logger: Logger,
  resolveSecurity: SecurityResolver,
  publicOrigin: PublicOrigin,
  requestStop?: (request: StopRequest) => void | Promise<void>,
  trustedPublicOrigin?: PublicOrigin,
): Promise<GraphqlApi> {
  const stop = requestStop && stopOf(requestStop, logger);
  const apollo = new ApolloServer<GraphqlContext>({
    schema: requireSessionOutsidePublicFields(
      makeExecutableSchema({
        typeDefs: [CORE_TYPE_DEFS, ...manifests.flatMap((manifest) => manifest.typeDefs ?? [])],
        resolvers: [
          CORE_RESOLVERS,
          { Query: { enabledModules: () => manifests.map(({ name }) => ({ id: name })) } },
          ...manifests.flatMap<Resolvers>((manifest) => manifest.resolvers ?? []),
        ],
      }),
    ),
    parseOptions: { maxTokens: MAX_TOKENS },
    validationRules: [depthLimit(MAX_DEPTH), singleMutationField],
    introspection: false,
    includeStacktraceInErrorResponses: false,
    formatError,
    // The server's main.ts owns SIGINT and SIGTERM.
    stopOnTerminationSignals: false,
    plugins: [
      ApolloServerPluginLandingPageDisabled(),
      ApolloServerPluginDrainHttpServer({ httpServer }),
      errorLoggingPlugin(logger),
    ],
  });
  await apollo.start();

  return {
    router: express.Router().use(
      "/api/graphql",
      express.json(),
      fromRequestTab,
      expressMiddleware(apollo, {
        context: createContext(resolveSecurity, publicOrigin, stop, trustedPublicOrigin),
      }),
    ),
    stop: () => apollo.stop(),
  };
}

/** Builds each request's context; a failure becomes a masked internal error. */
export function createContext(
  resolveSecurity: SecurityResolver,
  publicOrigin: PublicOrigin,
  requestStop?: (request: StopRequest) => void,
  trustedPublicOrigin?: PublicOrigin,
) {
  return async ({
    req,
    res,
  }: {
    req: express.Request;
    res: ServerResponse;
  }): Promise<GraphqlContext> => {
    // A bearer token belongs to the external agent, which GraphQL never serves, not even its public fields.
    if (req.headers.authorization !== undefined) {
      throw new GraphQLError("Sign in to continue.", {
        extensions: { code: "UNAUTHENTICATED", http: { status: 401 } },
      });
    }
    try {
      const started = performance.now();
      const { security, renewedCookies, browserSessionId } = await resolveSecurity(req.headers);
      // Shows in the browser's network panel how much of a request reading the session costs.
      res.appendHeader("Server-Timing", `security;dur=${(performance.now() - started).toFixed(1)}`);
      // The security resolver renews sessions; this HTTP boundary forwards their cookies.
      if (renewedCookies.length > 0) {
        res.appendHeader("Set-Cookie", renewedCookies);
      }
      const context: HttpGraphqlContext = new BrowserGraphqlContext(
        security,
        () => publicOrigin(req),
        {
          sessionId: browserSessionId ?? null,
          trustedLiveOrigin: () => trustedPublicOrigin?.(req) ?? Promise.resolve(null),
        },
      );
      if (requestStop) {
        let scheduled = false;
        context[stopRequest] = (request) => {
          if (scheduled) return;
          scheduled = true;
          afterResponse(res, () => requestStop(request));
        };
      }
      return context;
    } catch (error) {
      // Apollo reports context failures without a path, which formatError would pass
      // through as a request error; the code marks this one as internal.
      throw new GraphQLError("Internal server error", {
        originalError: error instanceof Error ? error : undefined,
        extensions: { code: "INTERNAL_SERVER_ERROR" },
      });
    }
  };
}

function afterResponse(response: ServerResponse, complete: () => void) {
  if (response.writableFinished || response.destroyed) {
    complete();
    return;
  }
  const done = () => {
    response.off("finish", done);
    response.off("close", done);
    complete();
  };
  response.once("finish", done);
  response.once("close", done);
}

export function graphqlBrowserSession(context: GraphqlContext) {
  return context instanceof BrowserGraphqlContext ? context.browser : null;
}

class BrowserGraphqlContext extends GraphqlContext {
  constructor(
    security: GraphqlContext["security"],
    publicOrigin: GraphqlContext["publicOrigin"],
    readonly browser: {
      sessionId: string | null;
      trustedLiveOrigin: () => Promise<string | null>;
    },
  ) {
    super(security, publicOrigin);
  }
}

/** Asks for the stop without the request waiting for it; a failure is logged. */
function stopOf(
  requestStop: (request: StopRequest) => void | Promise<void>,
  logger: Logger,
) {
  return (request: StopRequest) => {
    void Promise.resolve()
      .then(() => requestStop(request))
      .catch(() => logger.error(request, "Live could not stop after a request"));
  };
}

/** Runs the rest of the request for the tab it names; after the body is read, whose stream would lose it. */
const fromRequestTab: express.RequestHandler = (request, _response, next) =>
  fromTab(tabOf(request.get(TAB_HEADER)), next);
