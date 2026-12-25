import { Robot } from "@phosphor-icons/react";

import { ClaudeMark, CodexMark } from "@/features/externalAgents";

type Props = {
  /** The name the agent gave itself, or the app's own name. */
  client: string;
  size: number;
};

/** The agent maker's mark, or a robot for an agent we don't know. */
export function AgentMark({ client, size }: Props) {
  if (/^claude/i.test(client)) return <ClaudeMark size={size} />;
  if (/^(chatgpt|codex)/i.test(client)) return <CodexMark size={size} />;
  return <Robot size={size} aria-hidden />;
}
