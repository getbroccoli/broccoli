import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { AgentToolRun } from "@getbroccoli/sdk/agents";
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
  SANDBOX_CALL,
  SANDBOX_DEMO_START,
  SANDBOX_DEMO_UPDATE,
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

/** What the sandbox tools call: live's sandboxes, or, before the first sandbox, only a slot to prepare. */
export type SandboxTools = LiveSandboxTools | PreparingSandboxTools;

/** An installation with no agent slot yet: only sandbox_start, which asks for the slot. */
interface PreparingSandboxTools {
  sandboxes?: undefined;
  packages?: undefined;
  readouts?: undefined;
  preparation: SlotPreparation;
}

/** Live's sandboxes, the package uploads and review requests. */
interface LiveSandboxTools {
  sandboxes: SandboxService;
  packages?: ModulePackageService;
  review: SandboxReviewService;
  /** Asks for the agent slot a first sandbox needs, where the instance has none. */
  preparation?: SlotPreparation;
  readouts?: SandboxReadoutService;
  /** The demo owner's name, which no sample ticket may name. */
  demoOwnerName: string;
}

/** Adds the sandbox tools, each acting as the person behind `caller` and recording its call. */
/** The sandbox tools without upload while the agent slot cannot run what is uploaded. */
export async function withUploadsAccepted(
  tools: SandboxTools | undefined,
): Promise<SandboxTools | undefined> {
  if (!tools?.packages || (await tools.sandboxes.acceptsPackageUploads())) return tools;
  return { ...tools, packages: undefined };
}

export function registerSandboxTools(
  server: McpServer,
  caller: AgentCaller,
  tools: SandboxTools,
  run: AgentToolRun,
): void {
  const { ctx, clientId, origin } = caller;
  if (tools.sandboxes === undefined) {
    const { preparation } = tools;
    server.registerTool("sandbox_start", SANDBOX_DEMO_START, () =>
      run({ tool: "sandbox_start", answer: () => prepareSlotOf(preparation, ctx) }),
    );
    return;
  }
  const { sandboxes, packages, review, preparation, readouts, demoOwnerName } = tools;
  if (packages) {
    server.registerTool("sandbox_submit_candidate", SANDBOX_SUBMIT_CANDIDATE, () =>
      run({
        tool: "sandbox_submit_candidate",
        answer: () => packages.issueUploadLink(ctx, { origin, clientId }),
      }),
    );
  }
  server.registerTool("sandbox_start", packages ? SANDBOX_START : SANDBOX_DEMO_START, (input) =>
    run({
      tool: "sandbox_start",
      answer: () => offeringReplacement(() => startOf(sandboxes, preparation, ctx, input)),
    }),
  );
  server.registerTool("sandbox_update", packages ? SANDBOX_UPDATE : SANDBOX_DEMO_UPDATE, (input) =>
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
  if (readouts) registerRunTools(server, caller, { sandboxes, readouts, demoOwnerName }, run);
}

function registerRunTools(
  server: McpServer,
  { ctx, origin }: AgentCaller,
  {
    sandboxes,
    readouts,
    demoOwnerName,
  }: { sandboxes: SandboxService; readouts: SandboxReadoutService; demoOwnerName: string },
  run: AgentToolRun,
): void {
  server.registerTool("sandbox_sign_in_as", SANDBOX_SIGN_IN_AS, (input) =>
    run({
      tool: "sandbox_sign_in_as",
      answer: () => {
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
        return readouts.callGraphql(ctx, input, sandboxes.sampleTicket, signal);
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
          const page = await readouts.readLogs(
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
      answer: () => readouts.readMail(ctx, { ...input, before: before ?? null }, signal),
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

/** Asks for the agent slot, and tells the agent to call again once it is ready. */
async function prepareSlotOf(preparation: SlotPreparation, ctx: AgentCaller["ctx"]) {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  requireAgentWriteScope(ctx);
  await preparation.prepare("AGENT");
  return {
    state: "PREPARING" as const,
    retryAfterSeconds: PREPARING_RETRY_SECONDS,
    message: `Preparing a place to run your sandbox. Call sandbox_start again with the same arguments in about ${PREPARING_RETRY_SECONDS} seconds.`,
  };
}

/** A new sandbox from a name and any packages, or a stored one by its id. */
async function startOf(
  sandboxes: SandboxService,
  preparation: SlotPreparation | undefined,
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
  if (preparation?.canPrepare("AGENT")) {
    return prepareSlotOf(preparation, ctx);
  }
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

function statusAnswerOf(status: SandboxStatus) {
  const { run } = status;
  return {
    ...status,
    lastUsedAt: status.lastUsedAt.toISOString(),
    run: run && {
      ...run,
      startedAt: run.startedAt.toISOString(),
      endedAt: run.endedAt?.toISOString() ?? null,
    },
  };
}
