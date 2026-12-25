import { t } from "@/i18n";

import { AGENT_APPS, agentAppOf } from "./agentApps";
import { CopyableText } from "./CopyableText";
import { CopyAndOpen } from "./CopyAndOpen";

type Props = {
  /** The name the agent gave itself. */
  client: string;
};

/** A first question that shows whether a newly connected agent can use Broccoli. */
export function TryAgent({ client }: Props) {
  const app = agentAppOf(client);
  return (
    <div className="flex flex-col gap-3 border-t p-6 text-sm max-sm:px-4 max-sm:py-5">
      <div>
        <h2 className="font-semibold">{t("mcpAgents.try.title")}</h2>
        <p className="text-muted-foreground">{t("mcpAgents.try.detail", { client })}</p>
      </div>
      {app ? (
        <CopyAndOpen text={AGENT_APPS[app].testPrompt} client={app} url={AGENT_APPS[app].chatUrl} />
      ) : (
        <CopyableText text={AGENT_APPS.CLAUDE.testPrompt} />
      )}
    </div>
  );
}
