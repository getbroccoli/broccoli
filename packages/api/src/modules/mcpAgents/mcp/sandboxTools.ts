import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { AgentToolRun } from "@getbroccoli/sdk/agents";
import type { ZodRawShape, ZodType } from "zod";
import { requireAgentWriteScope } from "@getbroccoli/sdk/security";

import {
  type SandboxReadoutService,
  type SandboxService,
  type SandboxStatus,
  type SlotPreparation,
  SandboxSlotBusy,
  type SupportedStartingData,
} from "../../../core/sandboxes";
import type { ModulePackageService } from "../../modulePackages";
import type { SandboxReviewService } from "../app";
import type { AgentCaller } from "./mcpAgentTools";
import {
  LIVE_COPY_WARNING,
  SANDBOX_CALL,
  SANDBOX_LOGS,
  SANDBOX_MAIL,
  SANDBOX_REQUEST_REVIEW,
  SANDBOX_RESET,
  SANDBOX_SIGN_IN_AS,
  SANDBOX_START,
  SANDBOX_STATUS,
  SANDBOX_STOP,
  SANDBOX_SUBMIT_CANDIDATE,
  SANDBOX_UPDATE,
} from "./sandboxToolDefinitions";

/** What the sandbox tools call: live's sandboxes, or, before the agent slot exists, a way to ask for it. */
export type SandboxTools = LiveSandboxTools | PreparingSandboxTools;

/** An installation with no sandbox service yet: every sandbox tool asks for the agent slot. */
interface PreparingSandboxTools {
  sandboxes?: undefined;
  packages?: undefined;
  preparation: SlotPreparation;
}

/** Live's sandboxes, the package uploads and review requests. */
interface LiveSandboxTools {
  sandboxes: SandboxService;
  packages: ModulePackageService;
  review: SandboxReviewService;
  /** Asks for the agent slot, where the instance has none. */
  preparation?: SlotPreparation;
  readouts?: SandboxReadoutService;
  /** The demo owner's name, which no sample ticket may name. */
  demoOwnerName: string;
}

/** Every sandbox tool, listed whatever the agent slot's state, since agents keep the list they first read. */
const SANDBOX_TOOL_DEFINITIONS = {
  sandbox_submit_candidate: SANDBOX_SUBMIT_CANDIDATE,
  sandbox_start: SANDBOX_START,
  sandbox_update: SANDBOX_UPDATE,
  sandbox_reset: SANDBOX_RESET,
  sandbox_stop: SANDBOX_STOP,
  sandbox_status: SANDBOX_STATUS,
  sandbox_request_review: SANDBOX_REQUEST_REVIEW,
  sandbox_sign_in_as: SANDBOX_SIGN_IN_AS,
  sandbox_call: SANDBOX_CALL,
  sandbox_logs: SANDBOX_LOGS,
  sandbox_mail: SANDBOX_MAIL,
};

/** Adds the sandbox tools, each acting as the person behind `caller` and recording its call. */
export function registerSandboxTools(
  server: McpServer,
  caller: AgentCaller,
  tools: SandboxTools,
  run: AgentToolRun,
): void {
  const { preparation } = tools;
  if (tools.sandboxes === undefined || preparation?.canPrepare("AGENT")) {
    registerSlotRequests(server, caller.ctx, preparation!, run);
    return;
  }
  registerLiveTools(server, caller, tools, run);
}

/**
 * Before the agent slot exists: starting a sandbox or uploading a package asks for it and tells the
 * agent to call again; no run exists yet for the other tools to act on.
 */
function registerSlotRequests(
  server: McpServer,
  ctx: AgentCaller["ctx"],
  preparation: SlotPreparation,
  run: AgentToolRun,
): void {
  // Typed by their shape alone: a slot request reads none of a tool's input.
  const definitions: [
    string,
    { inputSchema?: ZodRawShape; outputSchema: ZodRawShape | ZodType },
  ][] = Object.entries(SANDBOX_TOOL_DEFINITIONS);
  for (const [tool, definition] of definitions) {
    server.registerTool(tool, definition, () =>
      run({ tool, answer: () => answerBeforeSlot(preparation, ctx, tool) }),
    );
  }
}

function registerLiveTools(
  server: McpServer,
  caller: AgentCaller,
  { sandboxes, packages, review, readouts, demoOwnerName }: LiveSandboxTools,
  run: AgentToolRun,
): void {
  const { ctx, clientId, origin } = caller;
  server.registerTool("sandbox_submit_candidate", SANDBOX_SUBMIT_CANDIDATE, () =>
    run({
      tool: "sandbox_submit_candidate",
      answer: async () => {
        await requireUploadsAccepted(sandboxes);
        return packages.issueUploadLink(ctx, { origin, clientId });
      },
    }),
  );
  server.registerTool("sandbox_start", SANDBOX_START, (input) =>
    run({
      tool: "sandbox_start",
      answer: () => offeringReplacement(() => startOf(sandboxes, ctx, input)),
    }),
  );
  server.registerTool("sandbox_update", SANDBOX_UPDATE, (input) =>
    run({ tool: "sandbox_update", answer: () => sandboxes.update(ctx, input) }),
  );
  server.registerTool("sandbox_reset", SANDBOX_RESET, (input) =>
    run({ tool: "sandbox_reset", answer: () => sandboxes.reset(ctx, input) }),
  );
  server.registerTool("sandbox_stop", SANDBOX_STOP, (input) =>
    run({
      tool: "sandbox_stop",
      answer: async () => {
        await sandboxes.stop(ctx, input);
        return {};
      },
    }),
  );
  server.registerTool("sandbox_status", SANDBOX_STATUS, (input) =>
    run({
      tool: "sandbox_status",
      answer: async () => ({
        sandboxes: (await sandboxes.status(ctx, input)).sandboxes.map(statusAnswerOf),
      }),
      countOf: ({ sandboxes: shown }) => shown.length,
    }),
  );
  server.registerTool("sandbox_request_review", SANDBOX_REQUEST_REVIEW, (input) =>
    run({ tool: "sandbox_request_review", answer: () => review.requestReview(ctx, input) }),
  );
  registerRunTools(server, caller, { sandboxes, readouts, demoOwnerName }, run);
}

function registerRunTools(
  server: McpServer,
  { ctx, origin }: AgentCaller,
  {
    sandboxes,
    readouts,
    demoOwnerName,
  }: { sandboxes: SandboxService; readouts?: SandboxReadoutService; demoOwnerName: string },
  run: AgentToolRun,
): void {
  const collected = (): SandboxReadoutService => {
    if (readouts) return readouts;
    throw new ApplicationError("UNAVAILABLE", "This Broccoli does not collect sandbox output.");
  };
  server.registerTool("sandbox_sign_in_as", SANDBOX_SIGN_IN_AS, (input) =>
    run({
      tool: "sandbox_sign_in_as",
      answer: () => {
        collected();
        refuseSampleOwner(input.personName, demoOwnerName);
        return sandboxes.openSampleTicket(ctx, input, () => Promise.resolve(origin));
      },
    }),
  );
  server.registerTool("sandbox_call", SANDBOX_CALL, (input, { signal }) =>
    run({
      tool: "sandbox_call",
      answer: () => {
        refuseSampleOwner(input.personName, demoOwnerName);
        return collected().callGraphql(ctx, input, sandboxes.sampleTicket, signal);
      },
    }),
  );
  server.registerTool(
    "sandbox_logs",
    SANDBOX_LOGS,
    ({ since, before, minLevel, ...input }, { signal }) =>
      run({
        tool: "sandbox_logs",
        answer: async () => {
          const page = await collected().readLogs(
            ctx,
            {
              ...input,
              since: since === undefined ? null : new Date(since),
              before: before ?? null,
              minLevel: minLevel ?? null,
            },
            signal,
          );
          const entries = page.entries.map(({ seq, at, stream, level, text, truncated }) => ({
            seq,
            at,
            stream,
            level,
            text,
            truncated,
          }));
          return { ...page, entries };
        },
        countOf: ({ entries }) => entries.length,
      }),
  );
  server.registerTool("sandbox_mail", SANDBOX_MAIL, ({ before, ...input }, { signal }) =>
    run({
      tool: "sandbox_mail",
      answer: () => collected().readMail(ctx, { ...input, before: before ?? null }, signal),
      countOf: ({ mail }) => mail.length,
    }),
  );
}

/** The sandbox excludes the demo owner from sample people, so a ticket naming them only fails on open. */
function refuseSampleOwner(personName: string, demoOwnerName: string): void {
  // shortcut: name match covers the stock demo owner only; a starting-data mode with another owner still gets the sandbox's refusal.
  if (personName === demoOwnerName) {
    throw invalidInput([{ field: "personName", code: "owner_not_sample" }]);
  }
}

const PREPARING_RETRY_SECONDS = 30;

const SLOT_REQUESTING_TOOLS = new Set(["sandbox_start", "sandbox_submit_candidate"]);

/** Asks for the agent slot, and tells the agent to call `tool` again once it is ready. */
async function answerBeforeSlot(
  preparation: SlotPreparation,
  ctx: AgentCaller["ctx"],
  tool: string,
) {
  if (!SLOT_REQUESTING_TOOLS.has(tool)) {
    throw new ApplicationError(
      "UNAVAILABLE",
      "No sandbox has run here yet: start one with sandbox_start.",
    );
  }
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  requireAgentWriteScope(ctx);
  await preparation.prepare("AGENT");
  const message = `Preparing a place to run your sandbox. Call ${tool} again with the same arguments in about ${PREPARING_RETRY_SECONDS} seconds.`;
  // Only sandbox_start's answer has room for the wait; sandbox_submit_candidate refuses with it.
  if (tool !== "sandbox_start") throw new ApplicationError("UNAVAILABLE", message);
  return { state: "PREPARING" as const, retryAfterSeconds: PREPARING_RETRY_SECONDS, message };
}

/** Refuses an upload while the agent slot shares live's site. */
async function requireUploadsAccepted(sandboxes: SandboxService): Promise<void> {
  if (await sandboxes.acceptsPackageUploads()) return;
  throw new ApplicationError(
    "UNAVAILABLE",
    "Candidate packages need the agent slot on a site apart from live's; its owner can move it.",
  );
}

/** A new sandbox from a name and any packages, or a stored one by its id. */
async function startOf(
  sandboxes: SandboxService,
  ctx: AgentCaller["ctx"],
  {
    name,
    packageIds,
    sandboxId,
    replaceRunId,
    startingData,
  }: {
    name?: string;
    packageIds?: string[];
    sandboxId?: string;
    replaceRunId?: string;
    startingData?: SupportedStartingData;
  },
) {
  if (sandboxId !== undefined) {
    if (name !== undefined) throw invalidInput([{ field: "name", code: "not_with_sandbox_id" }]);
    if (startingData !== undefined) {
      throw invalidInput([{ field: "startingData", code: "not_with_sandbox_id" }]);
    }
    return sandboxes.startStored(ctx, { sandboxId, packageIds, replaceRunId });
  }
  if (name === undefined) throw invalidInput([{ field: "name", code: "required" }]);
  // Without packages, a new sandbox runs the demo build.
  return sandboxes.start(ctx, {
    name,
    slot: "AGENT",
    startingData: startingData ?? "DEMO_DATA",
    packageIds: packageIds ?? [],
    replaceRunId,
  });
}

/** Adds the running run's id to a busy-slot refusal when the caller may replace it. */
async function offeringReplacement<T>(start: () => Promise<T>): Promise<T> {
  try {
    return await start();
  } catch (error) {
    if (error instanceof SandboxSlotBusy && error.runningRunId) {
      throw new ApplicationError(
        "CONFLICT",
        `${error.message} To replace it, call sandbox_start again with replaceRunId ${error.runningRunId}.`,
      );
    }
    throw error;
  }
}

export function statusAnswerOf(status: SandboxStatus) {
  const { run } = status;
  return {
    ...status,
    ...(status.startingData === "FULL_SNAPSHOT" && { warning: LIVE_COPY_WARNING }),
    lastUsedAt: status.lastUsedAt.toISOString(),
    lastPublish: status.lastPublish && {
      ...status.lastPublish,
      requestedAt: status.lastPublish.requestedAt?.toISOString() ?? null,
    },
    run: run && {
      ...run,
      startedAt: run.startedAt.toISOString(),
      endedAt: run.endedAt?.toISOString() ?? null,
    },
  };
}
