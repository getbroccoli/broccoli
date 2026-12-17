import { type ModuleToolPart, reaches } from "./mcpAgentTools";
import { SANDBOX_INSTRUCTION, SANDBOX_TOOL_AREA } from "./sandboxToolDefinitions";

/** Far more than an agent answering a person's questions needs. */
export const CALLS_PER_PERSON_PER_MINUTE = 120;
/** Room for a few people's agents behind one address; bounds token guessing from it. */
export const CALLS_PER_ADDRESS_PER_MINUTE = 600;

/** What the agent reads when it connects: who it acts for and its limits; modules add their lines. */
const INSTRUCTIONS = [
  "🥦 You're in Broccoli, acting as the signed-in person: you see and change only what they can.",
  "Start with who_am_i; it gives today's date for working out dates.",
  `Broccoli takes at most ${CALLS_PER_PERSON_PER_MINUTE} calls a minute for each person. A rate-limited call says how many seconds to wait before trying again.`,
  "For a task with cardMode DECIDE_WITH_CARD_BUTTONS, use show_approval when available so the person can press a button. For DECIDE_THROUGH_LINK, give the person the task's link: item approvals are decided in Broccoli. You never decide yourself.",
  "Before building, changing or debugging a Broccoli module, read sandbox_module_guide.",
  "Begin every answer that uses Broccoli with 🥦.",
];

/** The instructions an agent reads on connect: Broccoli's lines, then those of the modules it reaches. */
export function instructionsOf(
  toolParts: readonly ModuleToolPart[],
  withSandboxes: boolean,
  reach: ReadonlySet<string> | null,
): string {
  return [
    ...INSTRUCTIONS,
    ...(withSandboxes && reaches(SANDBOX_TOOL_AREA, reach) ? [SANDBOX_INSTRUCTION] : []),
    ...toolParts.flatMap(({ module, part }) =>
      reach === null || reach.has(module) ? (part.instruction ?? []) : [],
    ),
  ].join(" ");
}
