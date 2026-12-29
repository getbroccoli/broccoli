import { AgentMark } from "./AgentMark";

type Props = { client: string };

/** An agent's mark in a tile, at the start of its card. */
export function AgentTile({ client }: Props) {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl border">
      <AgentMark client={client} size={20} />
    </span>
  );
}
