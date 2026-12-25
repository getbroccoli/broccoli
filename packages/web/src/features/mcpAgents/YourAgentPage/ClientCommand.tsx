import { t } from "@/i18n";

import { AgentMark } from "./AgentMark";
import { CopyableText } from "./CopyableText";

type Props = {
  client: string;
  /** The command that adds Broccoli to the client, or the address for a client without one. */
  line: string;
  /** What to do after running it. */
  then: string;
};

/** One client's command to copy, and the sign-in step after it. */
export function ClientCommand({ client, line, then }: Props) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <AgentMark client={client} size={16} />
        {client}
      </p>
      <CopyableText text={line} copyLabel={t("mcpAgents.cli.copyFor", { client })} />
      <p className="text-muted-foreground">{then}</p>
    </div>
  );
}
