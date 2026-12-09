import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import { MY_LEAVE_BALANCE, PREVIEW_LEAVE, REQUEST_LEAVE } from "./leaveToolDefinitions";
import { createMcpLeaveToolService } from "./leaveToolService";

/** The leave tools agents get: the caller's balance, a preview of their time off, and asking for it. */
export function leaveAgentTools(
  dependencies: Parameters<typeof createMcpLeaveToolService>[0],
): AgentToolPart {
  const leave = createMcpLeaveToolService(dependencies);
  return {
    instruction:
      "Before request_leave, always call preview_leave, show the person the days, the total and the balance after, and ask them to confirm; pass the previewed totalDays as expectedDays.",
    scopes: {
      my_leave_balance: { scope: "broccoli:read" },
      preview_leave: { scope: "broccoli:read" },
      request_leave: { scope: "broccoli:write" },
    },
    register(server, ctx, run) {
      server.registerTool("my_leave_balance", MY_LEAVE_BALANCE, () =>
        run({ tool: "my_leave_balance", answer: () => leave.myLeaveBalance(ctx) }),
      );
      server.registerTool("preview_leave", PREVIEW_LEAVE, (input) =>
        run({ tool: "preview_leave", answer: () => leave.previewLeave(ctx, input) }),
      );
      server.registerTool("request_leave", REQUEST_LEAVE, (input) =>
        run({ tool: "request_leave", answer: () => leave.requestLeave(ctx, input) }),
      );
    },
  };
}
