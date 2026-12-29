import { readFileSync } from "node:fs";
import type { Server, ServerResponse } from "node:http";

import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { makeExecutableSchema } from "@graphql-tools/schema";
import express from "express";
import {
  type DocumentNode,
  GraphQLError,
  type GraphQLFormattedError,
  type GraphQLSchema,
} from "graphql";
import type { Logger } from "@getbroccoli/sdk";
import { GraphqlContext, readSdl, type Resolvers } from "@getbroccoli/sdk/graphql";

import { fromRequestTab } from "../events";
import { type StopRequest, stopOf, stopOnceAfter } from "../liveStop";
import type { SecurityResolver } from "../security";
import type { SecurityContext } from "@getbroccoli/sdk/security";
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
/** Room for the ids of the 10,000 records an export preview may pick, and as many it leaves out. */
const MAX_BODY_BYTES = 1024 * 1024;

/** The origin browsers reach this instance at, for the request they sent. */
export type PublicOrigin = (request: express.Request) => Promise<string>;

/** Scalars and types that every module may use. */
const CORE_TYPE_DEFS = readSdl(import.meta.url, "./schema.graphql", readFileSync);
const CORE_RESOLVERS = { Date: DateScalar, DateTime: DateTimeScalar, JSON: JsonScalar };

export interface GraphqlApi {
  /** Serves `POST /api/graphql`. */
  router: express.Router;
  /** Runs one document outside `POST /api/graphql`, with the same limits, checks and logging. */
  execute: ExecuteGraphql;
  /** Drains in-flight requests and closes the HTTP server. */
  stop(): Promise<void>;
}

/** Runs a document as the person `security` carries, answering what GraphQL answers a browser. */
export type ExecuteGraphql = (operation: {
  document: DocumentNode;
  variables: Record<string, unknown>;
  security: SecurityContext;
  publicOrigin: string;
  /** The response a stop the operation asks for waits for. */
  response: ServerResponse;
}) => Promise<GraphqlAnswer>;

export interface GraphqlAnswer {
  data?: Record<string, unknown> | null;
  errors?: readonly GraphQLFormattedError[];
}

const stopRequest = Symbol("stopRequest");
type HttpGraphqlContext = GraphqlContext & {
  [stopRequest]?: (request: StopRequest) => void;
};

/** Requests graceful stop after the HTTP response for a newly committed release or module switch. */
export function stopAfterResponse(context: GraphqlContext, request: StopRequest) {
  (context as HttpGraphqlContext)[stopRequest]?.(request);
}

/** Builds the schema from the modules' SDL and resolvers. */
export function createSchema(
  manifests: readonly { name: string; typeDefs?: string; resolvers?: Resolvers }[],
): GraphQLSchema {
  return requireSessionOutsidePublicFields(
    makeExecutableSchema({
      typeDefs: [CORE_TYPE_DEFS, ...manifests.flatMap((manifest) => manifest.typeDefs ?? [])],
      resolvers: [
        CORE_RESOLVERS,
        { Query: { enabledModules: () => manifests.map(({ name }) => ({ id: name })) } },
        ...manifests.flatMap<Resolvers>((manifest) => manifest.resolvers ?? []),
      ],
    }),
  );
}

/** Starts Apollo Server on `schema`. */
export async function startGraphqlApi(
  schema: GraphQLSchema,
  httpServer: Server,
  logger: Logger,
  resolveSecurity: SecurityResolver,
  publicOrigin: PublicOrigin,
  requestStop?: (request: StopRequest) => void | Promise<void>,
  trustedPublicOrigin?: PublicOrigin,
): Promise<GraphqlApi> {
  const stop = requestStop && stopOf(requestStop, logger);
  const apollo = new ApolloServer<GraphqlContext>({
    schema,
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
      express.json({ limit: MAX_BODY_BYTES }),
      fromRequestTab,
      expressMiddleware(apollo, {
        context: createContext(resolveSecurity, publicOrigin, stop, trustedPublicOrigin),
      }),
    ),
    execute: async ({ document, variables, security, publicOrigin: origin, response }) => {
      const context: HttpGraphqlContext = new GraphqlContext(security, () =>
        Promise.resolve(origin),
      );
      if (stop) context[stopRequest] = stopOnceAfter(response, stop);
      const { body } = await apollo.executeOperation(
        { query: document, variables },
        { contextValue: context },
      );
      if (body.kind !== "single") throw new Error("GraphQL answered in parts.");
      return body.singleResult;
    },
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
      if (requestStop) context[stopRequest] = stopOnceAfter(res, requestStop);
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
