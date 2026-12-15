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
import {
  type CalledTool,
  type RefusalRecorder,
  recordRefusalBeforeToolRan,
  recordRateLimitedRefusal,
  refuseAgentCall,
  refuseForScope,
  refuseOutsideArea,
  unreached,
} from "./mcpAgentRefusal";
import {
  type AgentCaller,
  type AgentLocals,
  agentTokenIdOf,
  MCP_AGENT_TOOLS,
  type ModuleToolPart,
  registerMcpAgentTools,
} from "./mcpAgentTools";
import {
  CALLS_PER_ADDRESS_PER_MINUTE,
  CALLS_PER_PERSON_PER_MINUTE,
  instructionsOf,
} from "./mcpAgentInstructions";
import { type StopRequest, stopOnceAfter } from "../../../core/liveStop";
import type { AgentToolDefinition } from "./mcpAgentToolDefinitions";
import { modulePackageUploadHandlers } from "./modulePackageUpload";
import { RATE_LIMIT_WINDOW_MS, rateLimitRefusal } from "./mcpRateLimit";
import { SANDBOX_TOOLS } from "./sandboxToolDefinitions";
import type { SandboxTools } from "./sandboxTools";
import { MODULE_GUIDE, SDK_CHANGELOG } from "./moduleGuide";

/** Small enough to refuse anything but a tool call. */
const MAX_BODY_BYTES = 64 * 1024;

interface McpAgentRouterOptions {
  tools: McpAgentToolService;
  toolParts: readonly ModuleToolPart[];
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
  const perPerson = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: CALLS_PER_PERSON_PER_MINUTE,
    keyGenerator: (_request, response) => agentOf(response).ctx.user!.userId,
    handler: rateLimitRefusal(logger, "person", async (request, response) => {
      const caller = agentOf(response);
      const tool = toolCalledBy(request.body, offered);
      if (!tool) return;
      await recordRateLimitedRefusal(
        {
          ctx: caller.ctx,
          clientId: caller.clientId,
          agentTokenId: agentTokenIdOf(caller),
          activity,
        },
        tool.name,
      );
    }),
  });
  const router = express.Router();
  if (sandboxes?.packages) {
    router.post(
      "/module-packages",
      ...modulePackageUploadHandlers(resolveAgentSecurity, sandboxes.packages, logger),
    );
  }
  // Mounted under `/api`, so this is `MCP_PATH`.
  return router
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
      asAgent(publicOrigin, resolveAgentSecurity, { activity, logger, offered }),
      perPerson,
      answerWithTools({ ...options, offered }),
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
  activity: AgentActivityService;
  logger: Logger;
  sandboxes?: SandboxTools;
  requestStop?: (request: StopRequest) => void;
  offered: OfferedTools;
}

/**
 * Answers the call with a fresh MCP server holding the tools, acting as the call's person. A tool
 * call the server refused before the tool ran, such as for invalid input, is recorded as refused.
 */
function answerWithTools(answer: ToolAnswer): express.RequestHandler {
  return (request, response) => answerCall({ request, response, ...answer });
}

async function answerCall({
  request,
  response,
  activity,
  offered,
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
  const recorded = recordedActivity(activity);
  const server = new McpServer({ name: "broccoli", version: "1" }, { instructions });
  const sandboxes = registered.sandboxes && {
    ...registered.sandboxes,
    stopAfterRelease: requestStop && stopOnceAfter(response, requestStop),
  };
  registerMcpAgentTools(server, caller, {
    ...registered,
    logger,
    sandboxes,
    activity: recorded.activity,
  });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const tool = toolCalledBy(request.body, offered);
  const refusalDeps = {
    ctx: caller.ctx,
    clientId: caller.clientId,
    agentTokenId: agentTokenIdOf(caller),
    activity: recorded.activity,
    logger,
  };
  refuseUnrecordedCallsBeforeAnswer(transport, tool, recorded, refusalDeps);
  response.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response, request.body);
}

/** Records a refused offered call before its answer leaves, so the person's page never reads ahead of the line. */
function refuseUnrecordedCallsBeforeAnswer(
  transport: StreamableHTTPServerTransport,
  tool: CalledTool | null,
  recorded: RecordedActivity,
  refusalDeps: RefusalRecorder,
): void {
  const send = transport.send.bind(transport);
  transport.send = async (message, options) => {
    if (tool && !recorded.wasRecorded()) await recordRefusalBeforeToolRan(refusalDeps, tool.name);
    return send(message, options);
  };
}

interface RecordedActivity {
  activity: AgentActivityService;
  wasRecorded: () => boolean;
}

/** Wraps activity recording so the router knows whether the tool call recorded its own outcome. */
function recordedActivity(activity: AgentActivityService): RecordedActivity {
  let wasRecorded = false;
  return {
    activity: {
      ...activity,
      recordCall: (ctx, call) => {
        wasRecorded = true;
        return activity.recordCall(ctx, call);
      },
    },
    wasRecorded: () => wasRecorded,
  };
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
 * Lets the call through as the person its token acts for, when the token holds the tool's scope;
 * otherwise answers with the challenge that tells the agent how to get a better one, and records
 * the refused call.
 */
function asAgent(
  publicOrigin: (request: express.Request) => Promise<string>,
  resolveAgentSecurity: AgentSecurityResolver,
  {
    activity,
    logger,
    offered,
  }: { activity: AgentActivityService; logger: Logger; offered: OfferedTools },
): express.RequestHandler {
  return async (request, response, next) => {
    const origin = await publicOrigin(request);
    const metadata = `resource_metadata="${agentResourceMetadataOf(origin)}"`;
    const agent = await resolveAgentSecurity.ofToken(request.headers, origin);
    if ("refusal" in agent) {
      logger.warn({ reason: agent.refusal }, "MCP call refused");
      const error = agent.refusal === "NO_TOKEN" ? "" : 'error="invalid_token", ';
      refuseAgentCall(response, 401, `Bearer ${error}${metadata}`);
      return;
    }
    const tool = toolCalledBy(request.body, offered);
    const { security: ctx, clientId } = agent;
    const refusal = {
      ctx,
      clientId,
      agentTokenId: agentTokenIdOf({ ctx, clientId }),
      metadata,
      activity,
      logger,
      response,
    };
    if (tool && !agent.scopes.has(tool.scope)) {
      await refuseForScope({ tool, ...refusal });
      return;
    }
    if (tool && unreached(agent.reach, tool)) {
      await refuseOutsideArea({ tool, ...refusal });
      return;
    }
    (response.locals as AgentLocals).agent = { ctx, clientId, reach: agent.reach, origin };
    next();
  };
}

/** The person and agent `asAgent` resolved for this call. */
function agentOf(response: express.Response): AgentCaller {
  return (response.locals as AgentLocals).agent!;
}

/**
 * The offered tool a request calls, with the scope it needs; null for a request that runs none,
 * such as a tools list or an unknown tool.
 */
function toolCalledBy(body: unknown, offered: OfferedTools): CalledTool | null {
  const { method, params } = (body ?? {}) as { method?: unknown; params?: { name?: unknown } };
  const name = params?.name;
  if (method !== "tools/call" || typeof name !== "string" || !Object.hasOwn(offered, name)) {
    return null;
  }
  const { scope, area } = offered[name]!;
  return { name, scope, area };
}

type OfferedTools = Record<string, AgentToolDefinition>;

/** The tools this build offers agents, with their scopes and areas: the built-in ones, the sandbox ones and its modules'. */
function offeredTools(
  toolParts: readonly ModuleToolPart[],
  sandboxes?: SandboxTools,
): OfferedTools {
  const offered: OfferedTools = {
    ...MCP_AGENT_TOOLS,
    ...(sandboxes ? SANDBOX_TOOLS : {}),
  };
  for (const { module, part } of toolParts) {
    for (const [name, { scope }] of Object.entries(part.scopes)) {
      // A second declaration would override a tool's scope while another handler answers.
      if (Object.hasOwn(offered, name)) throw new Error(`The agent tool ${name} is offered twice`);
      offered[name] = { scope, area: module };
    }
  }
  return offered;
}
