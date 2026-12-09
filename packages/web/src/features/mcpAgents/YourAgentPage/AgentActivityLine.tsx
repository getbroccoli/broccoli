import { cn } from "@getbroccoli/web-sdk/ui";

import type { YourAgentActivityQuery } from "@/__generated__/graphql";

import { agentActivityAgent, agentActivityLabel } from "../agentActivityLabel";
import { OutcomeBadge } from "./OutcomeBadge";
import { OUTCOME_LOOKS } from "./outcomeLooks";
import { timeAgo } from "./timeAgo";

type Props = {
  line: YourAgentActivityQuery["myAgentActivity"]["edges"][number]["node"];
  /** Who the agent acts as: the person's name, or their email without an employee. */
  personName: string;
};

/** One call of the person's agent: what it did, which token made it, how Broccoli ended it, and when. */
export function AgentActivityLine({ line, personName }: Props) {
  const { Icon, tile } = OUTCOME_LOOKS[line.outcome];
  return (
    <li className="agent-activity-line flex items-center gap-3 px-4 py-2.5">
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", tile)}>
        <Icon size={14} weight="bold" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        {agentActivityLabel(line)}
        {line.tokenName && (
          <span className="text-muted-foreground">
            {" · "}
            {agentActivityAgent(line, personName)}
          </span>
        )}
      </span>
      <OutcomeBadge outcome={line.outcome} />
      <span className="shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {timeAgo(line.calledAt)}
      </span>
    </li>
  );
}
