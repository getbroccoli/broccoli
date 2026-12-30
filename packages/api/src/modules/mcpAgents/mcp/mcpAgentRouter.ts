import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "@getbroccoli/sdk";

import {
  type AgentActivityService,
  agentResourceMetadataOf,
  type AgentSecurityResolver,
} from "../../../core/agentAccess";
import type { McpAgentToolService } from "../app";
import { agentFilesRouter } from "./agentFilesRouter";
import { refuseAgentCall, refuseForScope, refuseOutsideArea, unreached } from "./mcpAgentRefusal";
import {
  type AgentLocals,
  agentOf,
  type ModuleToolPart,
  type OfferedTools,
  offeredTools,
  registerMcpAgentTools,
  toolCalledBy,
  toolOf,
} from "./mcpAgentTools";
import { CALLS_PER_ADDRESS_PER_MINUTE, instructionsOf } from "./mcpAgentInstructions";
import { type StopRequest, stopOnceAfter } from "../../../core/liveStop";
import { modulePackageUploadHandlers } from "./modulePackageUpload";
import { personRateLimit, RATE_LIMIT_WINDOW_MS, rateLimitRefusal } from "./mcpRateLimit";
import type { AgentOperations, OperationCatalogue } from "./operations";
import { finishCallActivityBeforeAnswer, recordedActivity } from "./recordedActivity";
import type { SandboxTools } from "./sandboxTools";
import { MODULE_GUIDE, SDK_CHANGELOG } from "./moduleGuide";

/** Small enough to refuse anything but a tool call. */
const MAX_BODY_BYTES = 64 * 1024;

interface McpAgentRouterOptions {
  tools: McpAgentToolService;
  toolParts: readonly ModuleToolPart[];
  /** What the operation tools find and run. */
  operations: AgentOperations;
  activity: AgentActivityService;
  logger: Logger;
  /** The sandbox tools where live has an agent slot or can ask for one. */
  sandboxes?: SandboxTools;
  /** Stops live for a newly committed release, as Studio's Publish does. */
  requestStop?: (request: StopRequest) => void;
}

/**
 * `POST /api/mcp`: the MCP server people's own agents call, stateless, by the agent's bearer
 * token alone, acting as the person. A cookie never counts here. Answers are never cached.
 * `GET /api/module-guide`: the module guide as a skill, for anyone, since it holds no instance data.
 */
export function mcpAgentRouter(
  publicOrigin: (request: express.Request) => Promise<string>,
  resolveAgentSecurity: AgentSecurityResolver,
  options: McpAgentRouterOptions,
): express.Router {
  const { toolParts, activity, logger, sandboxes } = options;
  const offered = offeredTools(toolParts, sandboxes);
  const perPerson = personRateLimit(logger, activity);
  const router = express.Router();
  if (sandboxes?.packages) {
    router.post(
      "/module-packages",
      ...modulePackageUploadHandlers(resolveAgentSecurity, sandboxes.packages, logger),
    );
  }
  // Mounted under `/api`, so this is `MCP_PATH`.
  return router
    .use(agentFilesRouter(resolveAgentSecurity, options))
    .all("/mcp", onlyPost)
    .post(
      "/mcp",
      rateLimit({
        windowMs: RATE_LIMIT_WINDOW_MS,
        limit: CALLS_PER_ADDRESS_PER_MINUTE,
        // Without a trusted proxy the socket address counts; a forwarded header is ignored.
        validate: { xForwardedForHeader: false },
        handler: rateLimitRefusal(logger, "address"),
      }),
      express.json({ limit: MAX_BODY_BYTES }),
      refuseBatches,
      asAgent(publicOrigin, resolveAgentSecurity, {
        activity,
        logger,
        offered,
        catalogue: options.operations.catalogue,
      }),
      perPerson,
      answerWithTools(options),
    )
    .get("/module-guide", (_request, response) => {
      response.set("Cache-Control", "no-store").type("text/markdown").send(MODULE_GUIDE);
    })
    .get("/sdk-changelog", (_request, response) => {
      response.set("Cache-Control", "no-store").type("text/markdown").send(SDK_CHANGELOG);
    })
    .use(mcpErrorHandler(logger));
}

/** No caching on `/mcp`, and only POST. */
const onlyPost: express.RequestHandler = (request, response, next) => {
  response.set("Cache-Control", "no-store");
  if (request.method !== "POST") {
    response.set("Allow", "POST").sendStatus(405);
    return;
  }
  next();
};

/** What a call answers with: the tools, where sandbox tools come from, and where calls are recorded. */
interface ToolAnswer {
  tools: McpAgentToolService;
  toolParts: readonly ModuleToolPart[];
  operations: AgentOperations;
  activity: AgentActivityService;
  logger: Logger;
  sandboxes?: SandboxTools;
  requestStop?: (request: StopRequest) => void;
}

/**
 * Answers the call with a fresh MCP server holding the tools, acting as the call's person. A tool
 * call the server refused before the tool ran is recorded as a mistake in the call.
 */
function answerWithTools(answer: ToolAnswer): express.RequestHandler {
  return (request, response) => answerCall({ request, response, ...answer });
}

async function answerCall({
  request,
  response,
  activity,
  requestStop,
  logger,
  ...registered
}: ToolAnswer & { request: express.Request; response: express.Response }): Promise<void> {
  const caller = agentOf(response);
  const instructions = instructionsOf(
    registered.toolParts,
    registered.sandboxes !== undefined,
    caller.reach,
  );
  const recorded = recordedActivity(activity, logger);
  const server = new McpServer({ name: "broccoli", version: "1" }, { instructions });
  const sandboxes = registered.sandboxes && {
    ...registered.sandboxes,
    stopAfterRelease: requestStop && stopOnceAfter(response, requestStop),
  };
  registerMcpAgentTools(server, caller, {
    ...registered,
    operations: registered.operations.runnerFor(caller, response),
    logger,
    sandboxes,
    activity: recorded.activity,
  });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const tool = toolOf(response);
  finishCallActivityBeforeAnswer(transport, tool, recorded, {
    ctx: caller.ctx,
    clientId: caller.clientId,
    logger,
  });
  response.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response, request.body);
}

/**
 * Answers a body that is no JSON, or too large, as JSON-RPC does; any other failure logs only its
 * name, since a parser's message quotes the request.
 */
function mcpErrorHandler(logger: Logger): express.ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const type = (error as { type?: unknown }).type;
    if (type === "entity.parse.failed" || type === "entity.too.large") {
      const status = type === "entity.too.large" ? 413 : 400;
      response.status(status).json({
        jsonrpc: "2.0",
        error: { code: -32700, message: "Parse error" },
        id: null,
      });
      return;
    }
    logger.error({ error: (error as Error).name }, "MCP call failed");
    response
      .status(500)
      .json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  };
}

/** One request at a time, so each tool call is checked for its scope; MCP has no batches. */
const refuseBatches: express.RequestHandler = (request, response, next) => {
  if (Array.isArray(request.body)) {
    response.status(400).json({
      jsonrpc: "2.0",
      error: { code: -32600, message: "Batches are not supported" },
      id: null,
    });
    return;
  }
  next();
};

/**
 * Lets the call through as the person its token acts for, when the token reaches the tool's area
 * and holds its scope there; otherwise answers with the challenge that tells the agent how to get
 * a better one, and records the refused call.
 */
function asAgent(
  publicOrigin: (request: express.Request) => Promise<string>,
  resolveAgentSecurity: AgentSecurityResolver,
  {
    activity,
    logger,
    offered,
    catalogue,
  }: {
    activity: AgentActivityService;
    logger: Logger;
    offered: OfferedTools;
    catalogue: OperationCatalogue;
  },
): express.RequestHandler {
  return async (request, response, next) => {
    const origin = await publicOrigin(request);
    const metadata = `resource_metadata="${agentResourceMetadataOf(origin)}"`;
    const tool = toolCalledBy(request.body, offered, catalogue);
    const agent = await resolveAgentSecurity.ofToken(request.headers, origin, tool?.area);
    if ("refusal" in agent) {
      logger.warn({ reason: agent.refusal }, "MCP call refused");
      const error = agent.refusal === "NO_TOKEN" ? "" : 'error="invalid_token", ';
      refuseAgentCall(response, 401, `Bearer ${error}${metadata}`);
      return;
    }
    const { security: ctx, clientId } = agent;
    const refusal = {
      ctx,
      clientId,
      metadata,
      activity,
      logger,
      response,
    };
    if (tool && unreached(agent.reach, tool)) {
      await refuseOutsideArea({ tool, ...refusal });
      return;
    }
    if (tool && !agent.scopes.has(tool.scope)) {
      await refuseForScope({ tool, ...refusal });
      return;
    }
    (response.locals as AgentLocals).agent = { ctx, clientId, reach: agent.reach, origin };
    (response.locals as AgentLocals).tool = tool;
    next();
  };
}
