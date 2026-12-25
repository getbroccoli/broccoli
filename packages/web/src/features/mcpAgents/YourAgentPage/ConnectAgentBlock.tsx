import { ConnectAgentSteps } from "./ConnectAgentSteps";
import { SelfHostedNote } from "./SelfHostedNote";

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
      {selfHosted && <SelfHostedNote />}
      <ConnectAgentSteps address={address} />
    </div>
  );
}
