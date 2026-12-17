import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import type express from "express";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { AgentToolCall, AgentToolPart, AgentToolRun } from "@getbroccoli/sdk/agents";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  AGENT_TOKEN_CLIENT_ID,
  type AgentActivityOutcome,
  type AgentActivityService,
} from "../../../core/agentAccess";
import { SandboxReadoutRefused } from "../../../core/sandboxes";
import type { McpAgentToolService } from "../app";
import {
  ALWAYS_REACHABLE,
  APPROVAL_CARD_URI,
  DECIDE_APPROVAL,
  FIND_PEOPLE,
  LIST_LABELS,
  LIST_MODULE_OPTIONS,
  LIST_MY_TASKS,
  MCP_AGENT_TOOLS,
  MCP_APP_MIME_TYPE,
  SANDBOX_MODULE_GUIDE,
  SHOW_APPROVAL,
  UPDATE_MODULE_OPTIONS,
  WHO_AM_I,
  type AgentToolDefinition,
} from "./mcpAgentToolDefinitions";
import { moduleGuideStart } from "./moduleGuide";
import { type AgentToolRegistrar, guardedToolRegistrar } from "./mcpAgentToolInput";
import { SANDBOX_TOOL_AREA, SANDBOX_TOOLS } from "./sandboxToolDefinitions";
import { registerSandboxTools, type SandboxTools } from "./sandboxTools";

export { MCP_AGENT_TOOLS } from "./mcpAgentToolDefinitions";

/** A module's agent tools, with the module id that a token must reach to call them. */
export type ModuleToolPart = { module: string; part: AgentToolPart };

/** The person an agent's call acts for, which agent it is, where it reached Broccoli, and the areas it reaches. */
export interface AgentCaller {
  ctx: SecurityContext;
  clientId: string;
  origin: string;
  /** The token's areas; null for an OAuth connection, which reaches every area. */
  reach: ReadonlySet<string> | null;
}

/** What a request keeps about the person and agent its sign-in resolved; the address limit answers before that. */
export interface AgentLocals {
  agent?: AgentCaller;
  tool?: CalledTool | null;
}

/** A tool a request calls, with the scope and the area its token must hold. */
export interface CalledTool {
  name: string;
  scope: string;
  area: string;
}

export type OfferedTools = Record<string, AgentToolDefinition>;

/** The card a chat app shows for a task to decide; read once, shipped next to this file. */
const APPROVAL_CARD_HTML = readFileSync(new URL("./approvalCard.html", import.meta.url), "utf8");

/** Whether a token in `reach` calls a tool of `area`; without a reach, an OAuth connection reaches every area. */
export function reaches(area: string, reach: ReadonlySet<string> | null): boolean {
  return reach === null || area === ALWAYS_REACHABLE || reach.has(area);
}

/** The token that made a call, which its activity names; null for an OAuth connection. */
export function agentTokenIdOf({
  ctx,
  clientId,
}: Pick<AgentCaller, "ctx" | "clientId">): string | null {
  return clientId === AGENT_TOKEN_CLIENT_ID ? (ctx.agentConnection?.id ?? null) : null;
}

/** The person and agent `asAgent` resolved for this call. */
export function agentOf(response: express.Response): AgentCaller {
  return (response.locals as AgentLocals).agent!;
}

/** The offered tool `asAgent` resolved for this call, if any. */
export function toolOf(response: express.Response): CalledTool | null {
  return (response.locals as AgentLocals).tool ?? null;
}

/**
 * The offered tool a request calls, with the scope it needs; null for a request that runs none,
 * such as a tools list or an unknown tool.
 */
export function toolCalledBy(body: unknown, offered: OfferedTools): CalledTool | null {
  const { method, params } = (body ?? {}) as { method?: unknown; params?: { name?: unknown } };
  const name = params?.name;
  if (method !== "tools/call" || typeof name !== "string" || !Object.hasOwn(offered, name)) {
    return null;
  }
  const { scope, area } = offered[name]!;
  return { name, scope, area };
}

/** The tools this build offers agents, with their scopes and areas: the built-in ones, the sandbox ones and its modules'. */
export function offeredTools(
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

/** Adds the tools `caller` reaches to `server`, each acting as the person behind `caller` and recording its call. */
export function registerMcpAgentTools(
  server: McpServer,
  caller: AgentCaller,
  dependencies: {
    tools: McpAgentToolService;
    /** The tools of the modules the build runs. */
    toolParts: readonly ModuleToolPart[];
    /** Only where live has an agent slot. */
    sandboxes?: SandboxTools;
    activity: AgentActivityService;
    logger: Logger;
  },
): void {
  const { reach } = caller;
  const { tools, toolParts, sandboxes } = dependencies;
  const registeredTool = new AsyncLocalStorage<{ name: string; readOnly: boolean }>();
  const registrar = guardedToolRegistrar(server, {
    wrapCallback: (name, annotations, callback) => (input, extra) =>
      registeredTool.run({ name, readOnly: isReadOnlyTool(annotations) }, () =>
        callback(input, extra),
      ),
  });
  const run: AgentToolRun = (call) => resultOf(call, caller, dependencies, registeredTool);
  registerBuiltInTools(registrar, caller, tools, run);
  registerModuleToolParts(registrar, caller, toolParts, run);
  // The approval card is a person's decision, so no token reaches its tools.
  if (reach === null) registerApprovalTools(server, registrar, { caller, tools, run });
  if (sandboxes && reaches(SANDBOX_TOOL_AREA, reach))
    registerSandboxTools(registrar, caller, sandboxes, run);
}

/** Adds the built-in tools the token of `caller` reaches. */
function registerBuiltInTools(
  server: AgentToolRegistrar,
  { ctx, reach, origin }: AgentCaller,
  tools: McpAgentToolService,
  run: AgentToolRun,
): void {
  if (reaches(MCP_AGENT_TOOLS.who_am_i.area, reach))
    server.registerTool("who_am_i", WHO_AM_I, () =>
      run({ tool: "who_am_i", answer: () => tools.whoAmI(ctx) }),
    );
  if (reaches(MCP_AGENT_TOOLS.sandbox_module_guide.area, reach))
    server.registerTool("sandbox_module_guide", SANDBOX_MODULE_GUIDE, () =>
      run({
        tool: "sandbox_module_guide",
        answer: () => Promise.resolve({ guide: moduleGuideStart(origin) }),
      }),
    );
  if (reaches(MCP_AGENT_TOOLS.find_people.area, reach))
    server.registerTool("find_people", FIND_PEOPLE, (input) =>
      run({
        tool: "find_people",
        answer: () => tools.findPeople(ctx, input),
        countOf: (found) => found.people.length,
      }),
    );
  if (reaches(MCP_AGENT_TOOLS.list_labels.area, reach))
    server.registerTool("list_labels", LIST_LABELS, () =>
      run({
        tool: "list_labels",
        answer: () => tools.listLabels(ctx),
        countOf: (found) => found.labels.length,
      }),
    );
  if (reaches(MCP_AGENT_TOOLS.list_module_options.area, reach))
    server.registerTool("list_module_options", LIST_MODULE_OPTIONS, () =>
      run({
        tool: "list_module_options",
        answer: () => tools.listModuleOptions(ctx),
        countOf: (found) => found.modules.length,
      }),
    );
  if (reaches(MCP_AGENT_TOOLS.update_module_options.area, reach))
    server.registerTool("update_module_options", UPDATE_MODULE_OPTIONS, (input) =>
      run({ tool: "update_module_options", answer: () => tools.updateModuleOptions(ctx, input) }),
    );
  if (reaches(MCP_AGENT_TOOLS.list_my_tasks.area, reach))
    server.registerTool("list_my_tasks", LIST_MY_TASKS, () =>
      run({
        tool: "list_my_tasks",
        answer: () => tools.listMyTasks(ctx, { origin }),
        countOf: (found) =>
          found.needsYou.length + found.waitingOnOthers.length + found.resolvedRecently.length,
      }),
    );
}

/** Adds each module's tools when the token of `caller` reaches that module. */
function registerModuleToolParts(
  server: AgentToolRegistrar,
  { ctx, reach, origin }: AgentCaller,
  toolParts: readonly ModuleToolPart[],
  run: AgentToolRun,
): void {
  for (const { module, part } of toolParts) {
    if (reach === null || reach.has(module))
      part.register(scopedTools(server, part.scopes), ctx, run, { origin });
  }
}

/**
 * `server` for a module's tools, refusing one the module gave no scope: the scope check only knows
 * tools with a scope, so an unscoped tool would answer any token.
 */
function scopedTools(
  server: AgentToolRegistrar,
  scopes: AgentToolPart["scopes"],
): AgentToolRegistrar {
  return {
    registerTool: (name, config, callback) => {
      if (!Object.hasOwn(scopes, name)) {
        throw new Error(`The agent tool ${name} has no scope`);
      }
      return server.registerTool(name, config, callback);
    },
  };
}

/**
 * The approval card and its two tools: the model shows the card, and only the card decides, with
 * the one-time token Broccoli hands it beside the model's view.
 */
function registerApprovalTools(
  resources: Pick<McpServer, "registerResource">,
  server: AgentToolRegistrar,
  { caller, tools, run }: { caller: AgentCaller; tools: McpAgentToolService; run: AgentToolRun },
): void {
  const { ctx, origin } = caller;
  resources.registerResource(
    "approval-card",
    APPROVAL_CARD_URI,
    { title: "Approval card", mimeType: MCP_APP_MIME_TYPE },
    () => ({
      contents: [{ uri: APPROVAL_CARD_URI, mimeType: MCP_APP_MIME_TYPE, text: APPROVAL_CARD_HTML }],
    }),
  );
  server.registerTool("show_approval", SHOW_APPROVAL, ({ taskId }) =>
    run({
      tool: "show_approval",
      answer: () => tools.showApproval(ctx, { taskId, origin }),
      split: ({ card, token, expiresAt }) => ({
        shown: card,
        meta: token ? { "broccoli/cardToken": token, "broccoli/expiresAt": expiresAt } : {},
      }),
    }),
  );
  server.registerTool("decide_approval", DECIDE_APPROVAL, (input) =>
    run({ tool: "decide_approval", answer: () => tools.decideApproval(ctx, input) }),
  );
}

/**
 * The tool's answer; a refusal the person may read, or a failure that hides its cause. Records how
 * it ended as the person's agent activity.
 */
async function resultOf<T extends object>(
  { tool, answer, countOf, split }: AgentToolCall<T>,
  caller: AgentCaller,
  { activity, logger }: { activity: AgentActivityService; logger: Logger },
  registeredTool: AsyncLocalStorage<{ name: string; readOnly: boolean }>,
) {
  const userId = caller.ctx.user?.userId;
  const { name, readOnly } = registeredTool.getStore() ?? { name: tool, readOnly: false };
  const record = activityRecorder(activity, caller, name, readOnly);
  try {
    const value = await answer();
    const { shown, meta } = split ? split(value) : { shown: value, meta: undefined };
    const result = {
      content: [{ type: "text" as const, text: JSON.stringify(shown) }],
      structuredContent: shown as Record<string, unknown>,
      ...(meta ? { _meta: meta } : {}),
    };
    await record("answered_by_broccoli", countOf ? countOf(value) : null);
    return result;
  } catch (error) {
    if (error instanceof ApplicationError) {
      logger.warn({ tool: name, userId, code: error.code }, "MCP tool refused");
      await record("refused_by_broccoli");
    } else {
      // Only the name: a message may carry the data the tool read.
      logger.error({ error: (error as Error).name, tool: name, userId }, "MCP tool failed");
      await record("failed_in_broccoli");
    }
    const message =
      error instanceof ApplicationError
        ? refusalText(error)
        : "Broccoli could not answer; try again.";
    // The code is for the approval card, which re-offers its buttons only after invalid input.
    const code = error instanceof ApplicationError ? error.code : "INTERNAL";
    return {
      content: [{ type: "text" as const, text: message }],
      isError: true,
      _meta: {
        "broccoli/errorCode": code,
        ...(error instanceof SandboxReadoutRefused && { "broccoli/errorReason": error.reason }),
      },
    };
  }
}

/**
 * A refusal's message; the generic invalid-input one gains its fields and codes, so the agent can
 * explain it. A specific message, which the approval card shows as it is, stays alone.
 */
function refusalText({ message, fieldErrors }: ApplicationError): string {
  if (message !== GENERIC_INVALID_INPUT) {
    return message;
  }
  return `${message} ${fieldErrors.map(({ field, code }) => `${field}: ${code}`).join("; ")}`;
}

const GENERIC_INVALID_INPUT = invalidInput([]).message;

/** Whether a tool's registration says it only reads; missing, false or malformed hints count as a change. */
function isReadOnlyTool(annotations: unknown): boolean {
  if (typeof annotations !== "object" || annotations === null) return false;
  return (annotations as { readOnlyHint?: unknown }).readOnlyHint === true;
}

/** Records a tool call's outcome; only an answered call whose tool declared read-only counts as a read. */
function activityRecorder(
  activity: AgentActivityService,
  caller: AgentCaller,
  tool: string,
  readOnly: boolean,
) {
  const { ctx, clientId } = caller;
  const agentTokenId = agentTokenIdOf(caller);
  return (outcome: AgentActivityOutcome, resultCount: number | null = null) =>
    activity.recordCall(ctx, {
      clientId,
      tool,
      outcome,
      readOnly: outcome === "answered_by_broccoli" && readOnly,
      resultCount,
      agentTokenId,
    });
}
