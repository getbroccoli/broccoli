import { agentTool, agentToolPart, type AgentToolPart } from "@getbroccoli/sdk/agents";
import { MY_LEAVE_BALANCE, PREVIEW_LEAVE, REQUEST_LEAVE } from "./leaveToolDefinitions";
import { createMcpLeaveToolService } from "./leaveToolService";

/** The leave tools agents get: the caller's balance, a preview of their time off, and asking for it. */
export function leaveAgentTools(
  dependencies: Parameters<typeof createMcpLeaveToolService>[0],
): AgentToolPart {
  const leave = createMcpLeaveToolService(dependencies);
  return agentToolPart({
    instruction: [
      "Before request_leave, always call preview_leave, show the person the days, the total and the balance after, and ask them to confirm; pass the previewed totalDays as expectedDays.",
      ...SETTING_UP_LEAVE,
    ].join(" "),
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

/** How to change people's leave rules and balances through find_operations: it has no tool of its own, and agent tokens cannot do it. */
const SETTING_UP_LEAVE = [
  "Setting up leave, only if you have find_operations: Time off being on does not mean anyone has leave, so read timeOffTypes on Employee.",
  "Before changing leave rules or balances, run the matching preview (ownRulesPreview, termsChangePreview with leaveYears, openingBalancePreview, carriedOverDaysPreview), show the person the balances before and after, and make only the change they agree to. Where a change has no preview, say what it will do and ask first. Then read the rules, balance and history back and tell them what is stored.",
  "Days someone brings into a year can be all they have left or extra days on top of the year's allowance: ask which before you change anything.",
  "When you repeat a balance change, send the same requestId.",
  "Say what Broccoli does not hold or check, such as a country without public holidays. Never say that leave rules comply with a country's law.",
];
