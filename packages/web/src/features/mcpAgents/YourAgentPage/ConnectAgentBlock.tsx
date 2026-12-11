import { t } from "@/i18n";

import { ConnectAgentSteps } from "./ConnectAgentSteps";
import { CopyableText } from "./CopyableText";
import { SelfHostedNote } from "./SelfHostedNote";
import { WaitingForAgent } from "./WaitingForAgent";

type Props = {
  /** On a self-hosted instance, an agent keeps working only at the address it connected to. */
  selfHosted: boolean;
};

/** The address, client steps and waiting line a person follows to connect their agent. */
export function ConnectAgentBlock({ selfHosted }: Props) {
  // The address the browser is on: the one an agent's connection is issued for.
  const address = `${window.location.origin}/api/mcp`;
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="your-agent-address" className="flex flex-col gap-2">
        <span id="your-agent-address" className="text-sm font-semibold">
          {t("mcpAgents.address.label")}
        </span>
        <CopyableText text={address} />
        {selfHosted && <SelfHostedNote />}
      </section>
      <ConnectAgentSteps address={address} />
      <WaitingForAgent />
    </div>
  );
}
