import { agentActivityOutcomeWord } from "../agentActivityLabel";
import {
  agentActivityExactDateTime,
  agentActivityExactTime,
  agentActivitySpansDays,
} from "./agentActivityTime";
import type { AgentActivityCall } from "./agentActivityRows";

type Props = {
  calls: readonly AgentActivityCall[];
};

/** One row's calls newest first: exact time to the second, tool name and outcome word only. */
export function AgentActivityDetails({ calls }: Props) {
  const spansDays = agentActivitySpansDays(calls);
  return (
    <ol className="flex flex-col">
      {calls.map((call) => (
        <li
          key={call.id}
          data-activity-anchor={`call:${call.id}`}
          className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[12.5px] leading-[22px] sm:flex-nowrap sm:items-center"
        >
          <span className="shrink-0 tabular-nums">
            {spansDays
              ? agentActivityExactDateTime(call.calledAt)
              : agentActivityExactTime(call.calledAt)}
          </span>
          <code className="order-last min-w-0 basis-full font-mono text-xs leading-[22px] wrap-anywhere text-[oklch(0.35_0.012_80)] sm:order-none sm:flex-1 sm:basis-auto">
            {call.tool}
          </code>
          <span className="agent-activity-muted ml-auto shrink-0">
            {agentActivityOutcomeWord(call.outcome)}
          </span>
        </li>
      ))}
    </ol>
  );
}
