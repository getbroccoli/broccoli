import {
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import { readSdl } from "../../core/graphql";
import type { ApprovalService } from "../../core/approvals";
import type { ModuleDependencies, ModuleManifest } from "../../core/moduleManifest";
import type { TaskService } from "../../core/tasks";
import type { BankHolidayService } from "../bankHolidays";
import type { TimeOffService } from "../timeOff";
import { createMcpAgentToolService, createMcpLeaveToolService } from "./app";
import { createResolvers } from "./graphql";
import { mcpAgentRouter } from "./mcp";

// Public values.
export { createMcpAgentToolService, createMcpLeaveToolService } from "./app";

/**
 * A person's own agent, such as Claude, ChatGPT, Claude Code or Codex, connected over MCP: it
 * acts as that person, with their permissions, through the tools offered here.
 */
export function mcpAgentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
    /** Null in a build without time off: agents get no leave tools. */
    timeOff: TimeOffService | null;
    bankHolidays: BankHolidayService;
    approvals: Pick<ApprovalService, "requestApproval" | "cancelApproval">;
    tasks: Pick<TaskService, "listMyTasks" | "issueDecisionToken" | "markDone">;
  },
): ModuleManifest {
  const { logger } = dependencies;
  const tools = createMcpAgentToolService(dependencies);
  const { timeOff } = dependencies;
  const leave = timeOff ? createMcpLeaveToolService({ ...dependencies, timeOff }) : null;
  const activity = createAgentActivityService(dependencies);
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
    resolvers: createResolvers(createAgentConnectionService(dependencies), activity),
    router: (_resolveSecurity, publicOrigin, resolveAgentSecurity) =>
      mcpAgentRouter(publicOrigin, resolveAgentSecurity, { tools, leave, activity, logger }),
    jobs: deleteOldAgentActivityJob({ activity, logger }),
  };
}
