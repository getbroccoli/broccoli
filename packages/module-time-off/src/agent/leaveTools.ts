import { agentTool, agentToolPart, type AgentToolPart } from "@getbroccoli/sdk/agents";
import { MY_LEAVE_BALANCE, PREVIEW_LEAVE, REQUEST_LEAVE } from "./leaveToolDefinitions";
import { createMcpLeaveToolService } from "./leaveToolService";

/** The leave tools agents get: the caller's balance, a preview of their time off, and asking for it. */
export function leaveAgentTools(
  dependencies: Parameters<typeof createMcpLeaveToolService>[0],
): AgentToolPart {
  const leave = createMcpLeaveToolService(dependencies);
  return agentToolPart({
    instruction:
      "Before request_leave, always call preview_leave, show the person the days, the total and the balance after, and ask them to confirm; pass the previewed totalDays as expectedDays.",
    tools: [
      agentTool({
        ...MY_LEAVE_BALANCE,
        name: "my_leave_balance",
        scope: "broccoli:read",
        answer: leave.myLeaveBalance,
      }),
      agentTool({
        ...PREVIEW_LEAVE,
        name: "preview_leave",
        scope: "broccoli:read",
        answer: leave.previewLeave,
      }),
      agentTool({
        ...REQUEST_LEAVE,
        name: "request_leave",
        scope: "broccoli:write",
        answer: leave.requestLeave,
      }),
    ],
  });
}
